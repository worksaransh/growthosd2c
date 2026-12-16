// Applies one Proship tracking event to the parcel it is about, so shipment screens move without a file import. It only fills what the event knows;
// whatever an imported report put on the parcel (charges, state, order value) is left as it was. An event older than the parcel's latest one is kept
// in its history but doesn't move the status back.
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { linkParcelsToOrders } from "@/lib/orders/link";
import { parseProshipEvent } from "./proship-events";

export async function applyProshipEvent(
  businessId: string,
  body: string,
): Promise<"applied" | "ignored"> {
  const change = parseProshipEvent(body);
  if (!change) return "ignored";
  const existing = await db.shipment.findUnique({
    where: { businessId_awb: { businessId, awb: change.awb } },
    include: { deliveryEvents: { orderBy: { eventAt: "desc" }, take: 1 } },
  });
  const latest = existing?.deliveryEvents[0]?.eventAt ?? null;
  const newest = !latest || change.eventAt >= latest;

  const shipment =
    existing ??
    (await db.shipment.create({
      data: {
        businessId,
        awb: change.awb,
        courier: change.courier ?? "Proship",
        orderRef: change.orderRef,
        status: change.status,
        rawStatus: change.rawStatus,
        shippedAt: change.eventAt,
        paymentType: change.paymentType,
        orderValue:
          change.orderValue === null
            ? null
            : new Prisma.Decimal(change.orderValue),
      },
    }));

  const duplicate = await db.deliveryEvent.findFirst({
    where: {
      shipmentId: shipment.id,
      eventType: change.eventType,
      eventAt: change.eventAt,
    },
  });
  if (!duplicate)
    await db.deliveryEvent.create({
      data: {
        shipmentId: shipment.id,
        eventType: change.eventType,
        eventAt: change.eventAt,
        rawStatus: change.rawStatus,
      },
    });

  if (existing && newest) {
    await db.shipment.update({
      where: { id: shipment.id },
      data: {
        status: change.status,
        rawStatus: change.rawStatus,
        orderRef: existing.orderRef ?? change.orderRef,
        paymentType: existing.paymentType ?? change.paymentType,
        ...(change.pickedUp ? { shippedAt: change.eventAt } : {}),
        ...(change.delivered ? { deliveredAt: change.eventAt } : {}),
        ...(change.isRto && !existing.rtoAt ? { rtoAt: change.eventAt } : {}),
        ...(change.rtoDelivered ? { rtoDeliveredAt: change.eventAt } : {}),
      },
    });
  }
  if (change.isNdr && !duplicate) {
    const attempt =
      (await db.ndr.count({ where: { shipmentId: shipment.id } })) + 1;
    await db.ndr.create({
      data: {
        shipmentId: shipment.id,
        attemptNumber: attempt,
        reason: change.ndrReason,
      },
    });
    await db.shipment.update({
      where: { id: shipment.id },
      data: { ndrAttempts: attempt, ndrReason: change.ndrReason },
    });
  }
  if (change.isRto) {
    await db.rto.upsert({
      where: { shipmentId: shipment.id },
      create: {
        shipmentId: shipment.id,
        rtoInitiatedAt: change.eventAt,
        receivedBackAt: change.rtoDelivered ? change.eventAt : null,
      },
      update: change.rtoDelivered ? { receivedBackAt: change.eventAt } : {},
    });
  }
  if (!existing) await linkParcelsToOrders(db, businessId);
  return "applied";
}
