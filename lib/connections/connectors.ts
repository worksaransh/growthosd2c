import type { ConnectionSource } from "./catalog";
import { clarityConnector } from "./clarity";
import { delhiveryConnector } from "./delhivery";
import { ga4Connector } from "./ga4";
import { gokwikConnector } from "./gokwik";
import { payuConnector } from "./payu";
import { googleAdsConnector } from "./google-ads";
import { metaConnector } from "./meta";
import { shiprocketConnector } from "./shiprocket";
import { shopifyConnector } from "./shopify";
import type { Connector } from "./types";

/** The platforms the app reads by itself. The others can have their keys saved but are not read yet (see catalog.ts). */
export const CONNECTORS: Partial<Record<ConnectionSource, Connector>> = {
  shopify: shopifyConnector,
  meta_ads: metaConnector,
  google_ads: googleAdsConnector,
  ga4: ga4Connector,
  gokwik: gokwikConnector,
  payu: payuConnector,
  clarity: clarityConnector,
  shiprocket: shiprocketConnector,
  delhivery: delhiveryConnector,
};

export const SYNCABLE_SOURCES = Object.keys(CONNECTORS) as ConnectionSource[];

/** Reaching a "platform" on this computer is only ever allowed in tests and development, never in the app people use. */
export const allowLocalConnectors = (): boolean => process.env.D2C_ALLOW_LOCAL_CONNECTORS === "1" && process.env.NODE_ENV !== "production";
