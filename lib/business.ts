import { cache } from "react";
import { db } from "@/lib/db";

/** The business's display name and the settings that shape how dates and money are read. */
export const getBusiness = cache(async (businessId: string) =>
  db.business.findUniqueOrThrow({
    where: { id: businessId },
    select: { name: true, currency: true, timezone: true, financialYearStart: true },
  }),
);
