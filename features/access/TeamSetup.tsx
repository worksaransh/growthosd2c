"use client";

import { Check, Copy, Download, Eye, EyeOff, Plus, TriangleAlert, UserPlus, X } from "lucide-react";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { createTeamAction } from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/Button";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { Notice } from "@/components/ui/Notice";
import { OWNER_ROLE } from "@/lib/access/permissions";
import { MAX_TEAM_BATCH, opensOnlyHere, personMessage, sheetCsv, sheetText, signInAddress, type SheetLine } from "@/lib/access/team-batch";
import type { RoleRow } from "@/lib/access/types";
import { FIELD } from "./ui";

type Row = { key: number; email: string; name: string; role: string; error: string | null };

type Props = {
  roles: RoleRow[];
  /** Only an Owner can give the Owner role. */
  canGiveOwner: boolean;
  /** Where this page is being opened from, as the starting point for the address to hand out. */
  origin: string;
};

const START_ROWS = 3;
const COLUMNS = "sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_2rem]";

const blankRow = (key: number): Row => ({ key, email: "", name: "", role: "", error: null });

/**
 * Adds several people in one go, then shows each one's sign-in (ID, temporary password, role, address) to hand out. The
 * passwords live only in this component's state: the server never keeps them, so leaving the page is the last chance to copy.
 */
export function TeamSetup({ roles, canGiveOwner, origin }: Props) {
  const nextKey = useRef(START_ROWS);
  const [rows, setRows] = useState<Row[]>(() => Array.from({ length: START_ROWS }, (_, key) => blankRow(key)));
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [sheet, setSheet] = useState<SheetLine[]>([]);
  const [addressText, setAddressText] = useState(() => signInAddress(origin));
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [couldntCopy, setCouldntCopy] = useState(false);
  // Whose sign-in has been copied or downloaded at least once: Done only skips its "are you sure" when that is everyone.
  const [savedEmails, setSavedEmails] = useState<string[]>([]);

  const choosable = roles.filter((role) => canGiveOwner || role.name !== OWNER_ROLE);
  const filled = rows.filter((row) => row.email.trim() !== "" || row.name.trim() !== "");
  const address = signInAddress(addressText);

  // Closing or reloading the tab would lose passwords nobody has copied yet.
  const unsaved = sheet.some((line) => !savedEmails.includes(line.email));
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  function change(key: number, patch: Partial<Row>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch, error: null } : row)));
  }

  function addRow() {
    setRows((current) => [...current, blankRow(nextKey.current++)]);
  }

  function removeRow(key: number) {
    setRows((current) => (current.length > 1 ? current.filter((row) => row.key !== key) : current));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    if (filled.length === 0) {
      setProblem("Add at least one person.");
      return;
    }
    startTransition(async () => {
      const result = await createTeamAction({ people: filled.map((row) => ({ email: row.email, name: row.name, roles: row.role ? [row.role] : [] })) });
      if (!result.ok) {
        setProblem(result.error);
        return;
      }
      const made: SheetLine[] = [];
      const refused = new Map<number, string>();
      result.data.forEach((outcome, index) => {
        const row = filled[index];
        if (outcome.ok) made.push({ name: row.name.trim(), email: outcome.account.email, password: outcome.account.temporaryPassword, roles: [row.role] });
        else refused.set(row.key, outcome.error);
      });
      if (made.length > 0) {
        setSheet((current) => [...current, ...made]);
        setCopied(null);
      }
      // Whoever was made leaves the form; whoever wasn't stays, with the reason, to be fixed and sent again.
      const sent = new Set(filled.map((row) => row.key));
      setRows((current) => {
        const left = current.filter((row) => !sent.has(row.key) || refused.has(row.key)).map((row) => ({ ...row, error: refused.get(row.key) ?? row.error }));
        return left.length > 0 ? left : [blankRow(nextKey.current++)];
      });
      if (refused.size > 0) setProblem(`${refused.size} ${refused.size === 1 ? "person wasn't" : "people weren't"} added. The reason is under each one.`);
    });
  }

  const remember = (emails: string[]) => setSavedEmails((current) => [...new Set([...current, ...emails])]);

  /** `covers` is whose sign-in is in the text, so Done knows when everyone's has been saved somewhere. */
  async function copy(text: string, key: string, covers: string[]) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setCouldntCopy(false);
      remember(covers);
    } catch {
      setCouldntCopy(true);
    }
  }

  function download() {
    const file = new Blob([sheetCsv(sheet, address)], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = "d2c-team-sign-ins.csv";
    link.click();
    URL.revokeObjectURL(link.href);
    remember(sheet.map((line) => line.email));
  }

  function finish() {
    setSheet([]);
    setSavedEmails([]);
    setCopied(null);
    setShown(false);
  }

  return (
    <div className="flex flex-col gap-6">
      {sheet.length > 0 && (
        <section aria-labelledby="sign-in-list-title" className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-5">
          <div>
            <h2 id="sign-in-list-title" className="text-base font-semibold">
              Sign-in list: {sheet.length} account{sheet.length === 1 ? "" : "s"} created
            </h2>
            <p className="mt-1 text-sm text-ink-2">
              The temporary passwords are shown only now and can&apos;t be looked up later. Send each person only their own sign-in. They choose their own
              password the first time they sign in.
            </p>
          </div>

          <label className="flex max-w-xl flex-col gap-1.5 text-sm font-medium">
            Sign-in address to share
            <input type="text" inputMode="url" autoComplete="off" value={addressText} onChange={(event) => setAddressText(event.target.value)} className={FIELD} placeholder="https://your-dashboard-address" />
          </label>
          {address !== "" && address !== addressText && <p className="-mt-2 text-xs text-muted">Shared as {address}</p>}
          {opensOnlyHere(address) && (
            <Notice tone="warning" title="That address only opens on this computer">
              Your team can&apos;t reach it. Replace it with the address they will use, then copy the list.
            </Notice>
          )}

          <div role="region" aria-label="Sign-in list" tabIndex={0} className="overflow-x-auto rounded-md border border-line">
            <table className="min-w-full border-collapse text-left text-sm">
              <caption className="sr-only">Sign-in ID, temporary password and role for each new account</caption>
              <thead>
                <tr className="border-b border-line text-xs text-muted">
                  <th scope="col" className="px-3 py-2 font-medium">
                    Name
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    ID (email)
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Temporary password
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Role
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    <span className="sr-only">Copy</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sheet.map((line, index) => (
                  <tr key={line.email} className="border-b border-line last:border-0">
                    <td className="px-3 py-2">{line.name || <span className="text-muted">—</span>}</td>
                    <td className="px-3 py-2">{line.email}</td>
                    <td className="px-3 py-2 font-mono tracking-wide">{shown ? line.password : "•".repeat(line.password.length)}</td>
                    <td className="px-3 py-2">{line.roles.join(", ")}</td>
                    <td className="px-3 py-2 text-right">
                      <Button size="sm" variant="ghost" onClick={() => copy(personMessage(line, address), `message-${index}`, [line.email])}>
                        {copied === `message-${index}` ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
                        {copied === `message-${index}` ? "Copied" : "Copy sign-in message"}
                        <span className="sr-only"> for {line.email}</span>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" aria-pressed={shown} onClick={() => setShown((value) => !value)}>
              {shown ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
              {shown ? "Hide passwords" : "Show passwords"}
            </Button>
            <Button size="sm" onClick={() => copy(sheetText(sheet, address), "all", sheet.map((line) => line.email))}>
              {copied === "all" ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
              {copied === "all" ? "Copied" : "Copy the whole list"}
            </Button>
            <Button size="sm" onClick={download}>
              <Download size={14} aria-hidden />
              Download as CSV
            </Button>
            {unsaved ? (
              <ConfirmButton variant="ghost" size="sm" confirmLabel="Yes, I've saved them" cancelLabel="Go back" onConfirm={finish}>
                Done
              </ConfirmButton>
            ) : (
              <Button size="sm" variant="primary" onClick={finish}>
                Done
              </Button>
            )}
          </div>
          {couldntCopy && <p className="text-xs text-ink-2">Couldn&apos;t copy automatically. Use Show passwords, then copy them by hand, or download the CSV.</p>}
        </section>
      )}

      {/* noValidate: a mistake in one row shouldn't stop the others. The server checks every row and the reason shows under it. */}
      <form onSubmit={submit} noValidate aria-labelledby="team-form-title" className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-5">
        <div>
          <h2 id="team-form-title" className="text-base font-semibold">
            Add people
          </h2>
          <p className="mt-1 text-sm text-ink-2">
            Each person gets their own temporary password, shown once on the next screen, and chooses their own the first time they sign in. Up to {MAX_TEAM_BATCH} at a
            time. Someone who needs more than one role can be given the rest later under Users.
          </p>
        </div>

        <div aria-hidden className={`hidden gap-3 text-xs text-muted sm:grid ${COLUMNS}`}>
          <span>Email</span>
          <span>Name (optional)</span>
          <span>Role</span>
          <span />
        </div>

        <ul className="flex flex-col gap-4 sm:gap-3">
          {rows.map((row, index) => (
            <li key={row.key} className={`grid gap-2 sm:gap-3 ${COLUMNS} sm:items-start`}>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-muted sm:sr-only">Email, person {index + 1}</span>
                <input
                  type="email"
                  autoComplete="off"
                  name={`team-email-${row.key}`}
                  value={row.email}
                  onChange={(event) => change(row.key, { email: event.target.value })}
                  className={FIELD}
                  placeholder="name@yourcompany.com"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-muted sm:sr-only">Name (optional), person {index + 1}</span>
                <input
                  type="text"
                  autoComplete="off"
                  name={`team-name-${row.key}`}
                  value={row.name}
                  onChange={(event) => change(row.key, { name: event.target.value })}
                  className={FIELD}
                  maxLength={80}
                  placeholder="Full name"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-muted sm:sr-only">Role, person {index + 1}</span>
                <select name={`team-role-${row.key}`} value={row.role} onChange={(event) => change(row.key, { role: event.target.value })} className={FIELD}>
                  <option value="">Choose a role</option>
                  {choosable.map((role) => (
                    <option key={role.id} value={role.name}>
                      {role.name}
                    </option>
                  ))}
                </select>
              </label>
              <Button size="sm" variant="ghost" className="justify-self-start sm:justify-self-auto" disabled={rows.length === 1} onClick={() => removeRow(row.key)}>
                <X size={16} aria-hidden />
                <span className="sm:sr-only">Remove</span>
                <span className="sr-only"> person {index + 1}</span>
              </Button>
              {row.error && (
                <p role="alert" className="flex items-start gap-1.5 text-xs text-ink-2 sm:col-span-full">
                  <TriangleAlert size={14} aria-hidden className="mt-px shrink-0 text-warning" />
                  {row.error}
                </p>
              )}
            </li>
          ))}
        </ul>

        <details className="text-sm">
          <summary className="cursor-pointer text-ink-2 hover:text-ink">What each role can do</summary>
          <dl className="mt-2 grid gap-2 sm:grid-cols-2">
            {roles.map((role) => (
              <div key={role.id} className="rounded-md border border-line px-3 py-2">
                <dt className="font-medium">{role.name}</dt>
                <dd className="text-xs text-ink-2">{role.description || "No description."}</dd>
              </div>
            ))}
          </dl>
        </details>

        {problem && (
          <p role="alert" className="text-sm text-ink">
            {problem}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="primary" disabled={pending || filled.length === 0}>
            <UserPlus size={16} aria-hidden />
            {pending ? "Creating…" : filled.length > 1 ? `Create ${filled.length} accounts` : "Create account"}
          </Button>
          <Button onClick={addRow} disabled={pending || rows.length >= MAX_TEAM_BATCH}>
            <Plus size={16} aria-hidden />
            Add another person
          </Button>
          {pending && <span className="text-xs text-muted">This takes a moment for each person.</span>}
        </div>
      </form>
    </div>
  );
}
