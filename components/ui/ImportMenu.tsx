"use client";

import { Upload } from "lucide-react";
import Link from "next/link";
import { Popover } from "./Popover";
import { buttonClasses } from "./Button";

export type ImportChoice = { source: string; label: string };

/** Goes to the Import Center with the source chosen: one button for one source, a short menu for several. */
export function ImportMenu({ choices }: { choices: ImportChoice[] }) {
  if (choices.length === 0) return null;

  if (choices.length === 1) {
    return (
      <Link href={`/data/import-center?source=${choices[0].source}`} className={buttonClasses("secondary")}>
        <Upload size={16} aria-hidden />
        Import {choices[0].label} data
      </Link>
    );
  }
  return (
    <Popover
      align="right"
      panelClassName="w-56"
      buttonClassName={buttonClasses("secondary")}
      label={
        <>
          <Upload size={16} aria-hidden />
          Import data
        </>
      }
    >
      {(close) => (
        <ul className="flex flex-col">
          {choices.map((choice) => (
            <li key={choice.source}>
              <Link
                href={`/data/import-center?source=${choice.source}`}
                onClick={close}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-wash"
              >
                {choice.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Popover>
  );
}
