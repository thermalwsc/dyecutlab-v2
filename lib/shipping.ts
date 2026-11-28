/* =========================================================
   DYE CUT LAB — shipping details and tracking
============================================================
   The table and its rules are supabase/migrations/20261126000000_shipments.sql, and the database re-checks
   everything below (the carrier, the tracking number, an https tracking link, and that the order is shipped).
   These functions only decide what to ASK for and what to SHOW, so a person gets a plain message before the
   database has to refuse. Pure functions, covered by tests/shipping.test.ts. */

export const SHIPPING_CARRIERS = ["ups", "fedex", "dhl", "usps", "sf_express", "other"] as const;
export type ShippingCarrier = (typeof SHIPPING_CARRIERS)[number];

export const CARRIER_LABELS: Record<ShippingCarrier, string> = {
  ups: "UPS",
  fedex: "FedEx",
  dhl: "DHL",
  usps: "USPS",
  sf_express: "SF Express",
  other: "Other carrier",
};

export const TRACKING_MIN = 4;
export const TRACKING_MAX = 100;
export const SHIPPING_NOTE_MAX = 500;
export const CARRIER_NAME_MAX = 80;
export const TRACKING_URL_MAX = 500;

export function isShippingCarrier(value: unknown): value is ShippingCarrier {
  return typeof value === "string" && (SHIPPING_CARRIERS as readonly string[]).includes(value);
}

/* The carrier as a reader sees it: "UPS", or the name typed for "Other". */
export function carrierDisplay(carrier: string | null | undefined, carrierName?: string | null): string {
  if (carrier === "other") return (carrierName ?? "").trim() || CARRIER_LABELS.other;
  return isShippingCarrier(carrier) ? CARRIER_LABELS[carrier] : String(carrier ?? "");
}

/* Shipping details can be added once the order is marked shipped (and corrected after delivery). */
export const SHIPPING_OPEN_STATUSES = ["shipping", "delivered"] as const;
export function shippingOpen(status: string | null | undefined): boolean {
  return (SHIPPING_OPEN_STATUSES as readonly string[]).includes((status || "").toLowerCase());
}

/* The carrier's own tracking page for a number, or null when we do not know the carrier's address. */
export function trackingLinkFor(carrier: string | null | undefined, trackingNumber: string): string | null {
  const number = trackingNumber.trim();
  if (!number) return null;
  const n = encodeURIComponent(number);
  switch (carrier) {
    case "ups":
      return `https://www.ups.com/track?tracknum=${n}`;
    case "fedex":
      return `https://www.fedex.com/fedextrack/?trknbr=${n}`;
    case "dhl":
      return `https://www.dhl.com/global-en/home/tracking.html?tracking-id=${n}`;
    case "usps":
      return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}`;
    case "sf_express":
      return `https://www.sf-express.com/chn/en/dynamic_function/waybill/#search/bill-number/${n}`;
    default:
      return null;
  }
}

/* An address typed by the factory: only https, one line, a real address. Returns the clean address or null. */
export function cleanTrackingUrl(value: string | null | undefined): string | null {
  const text = (value ?? "").trim();
  if (!text || text.length > TRACKING_URL_MAX || /\s/.test(text)) return null;
  try {
    const url = new URL(text);
    return url.protocol === "https:" && url.hostname.includes(".") ? url.toString() : null;
  } catch {
    return null;
  }
}

/* The link to show: the one the factory gave if it is a safe https address, else the carrier's own page. */
export function trackingLinkToShow(shipment: { carrier: string; tracking_number: string; tracking_url?: string | null }): string | null {
  return cleanTrackingUrl(shipment.tracking_url) ?? trackingLinkFor(shipment.carrier, shipment.tracking_number);
}

export type ShipmentRecord = {
  carrier: ShippingCarrier;
  carrier_name: string | null;
  tracking_number: string;
  tracking_url: string | null;
  note: string | null;
};

/* What the factory typed, checked again on the server. `read` gives the text of a form field, or null. */
export function parseShipment(read: (name: string) => string | null): { ok: true; value: ShipmentRecord } | { ok: false; message: string } {
  const carrier = (read("carrier") ?? "").trim();
  if (!isShippingCarrier(carrier)) return { ok: false, message: "Choose the carrier." };

  const carrierName = (read("carrier_name") ?? "").trim();
  if (carrier === "other" && !carrierName) return { ok: false, message: "Say which carrier it is." };
  if (carrierName.length > CARRIER_NAME_MAX) return { ok: false, message: "That carrier name is too long." };

  const tracking = (read("tracking_number") ?? "").trim().replace(/\s+/g, " ");
  if (!tracking) return { ok: false, message: "Fill in the tracking number." };
  if (tracking.length < TRACKING_MIN || tracking.length > TRACKING_MAX || !/^[A-Za-z0-9][A-Za-z0-9 ._/-]*$/.test(tracking)) {
    return { ok: false, message: "That tracking number does not look right. Check it and try again." };
  }

  const rawUrl = (read("tracking_url") ?? "").trim();
  let trackingUrl: string | null = null;
  if (rawUrl) {
    trackingUrl = cleanTrackingUrl(rawUrl);
    if (!trackingUrl) return { ok: false, message: "The tracking link must be a web address that starts with https://." };
  }

  const note = (read("note") ?? "").trim();
  if (note.length > SHIPPING_NOTE_MAX) return { ok: false, message: "That note is too long. Please shorten it." };

  return {
    ok: true,
    value: {
      carrier,
      carrier_name: carrier === "other" ? carrierName : null,
      tracking_number: tracking,
      tracking_url: trackingUrl,
      note: note || null,
    },
  };
}

export type ShipmentRow = { id: string; created_at: string };

/* The newest record is the current one. */
export function latestShipment<T extends ShipmentRow>(rows: T[]): T | null {
  let best: T | null = null;
  for (const row of rows) if (!best || row.created_at > best.created_at) best = row;
  return best;
}

/* A database refusal turned into one plain sentence, never the database's own words. */
export function shippingDatabaseMessage(error: { code?: string } | null | undefined): string {
  switch (error?.code) {
    case "23514":
      return "That could not be saved. The order may not be marked as shipped yet.";
    case "42501":
      return "You can't do that on this project.";
    default:
      return "That could not be saved. Please try again.";
  }
}
