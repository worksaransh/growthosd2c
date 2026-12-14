"use client";

import { Plus, X } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/Button";
import { ExpensesPanel } from "./ExpensesPanel";

/**
 * Add rent, salaries or another expense without leaving the P&L: the same form and the same server action as Cost Master, in a side panel.
 * A native dialog, so focus stays inside while it is open, Escape closes it, and focus returns to the button.
 */
export function AddExpenseDrawer({ today }: { today: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => dialog.current?.showModal()}>
        <Plus size={14} aria-hidden /> Add an expense
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby="add-expense-title"
        onClick={(event) => event.target === dialog.current && dialog.current.close()}
        className="m-0 ml-auto h-dvh max-h-none w-full max-w-lg border-l border-line bg-page p-0 text-ink backdrop:bg-black/50"
      >
        <div className="flex h-full flex-col gap-4 overflow-y-auto p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="add-expense-title" className="text-base font-semibold">Add an expense</h2>
              <p className="text-sm text-ink-2">Rent, salaries and the rest. Once saved, the P&amp;L takes it off contribution to reach operating profit.</p>
            </div>
            <button type="button" onClick={() => dialog.current?.close()} className="rounded p-1.5 text-muted hover:bg-wash hover:text-ink">
              <X size={16} aria-hidden />
              <span className="sr-only">Close</span>
            </button>
          </div>
          <ExpensesPanel expenses={[]} today={today} canEdit compact />
        </div>
      </dialog>
    </>
  );
}
