// Shiprocket and Delhivery parcels go through the very importer Prozo's shipments report uses: one row per parcel, loaded into the shipments table.
// What differs is only where the file comes from, so each courier is the same definition under its own source name. A connector writes its rows with the
// headers this importer already recognises (see lib/connections/shiprocket.ts and delhivery.ts), so no extra column mapping is needed; a file a person
// downloads from the courier's own panel goes through the mapping step like Prozo's.
import type { CourierSource } from "@/lib/couriers";
import type { ImportDefinition } from "../types";
import { PROZO_SHIPMENTS } from "./prozo-shipments";

export const courierShipments = (source: CourierSource): ImportDefinition => ({ ...PROZO_SHIPMENTS, source });

export const SHIPROCKET_SHIPMENTS = courierShipments("shiprocket");
export const DELHIVERY_SHIPMENTS = courierShipments("delhivery");
