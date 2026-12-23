import { Broker } from "@/lib/types";
import { canonicalCity } from "@/lib/cities";
import { resolveTradeName } from "@/lib/format-broker-name";

/**
 * The minimum a broker card and the client-side search need.
 *
 * The directory page used to hand the whole `Broker[]` to a client component,
 * which serialised every field — address, source URL, description, segments —
 * into the HTML payload a second time. This shape carries only what is
 * rendered or searched, and omits the legal name when it matches the trade
 * name, which is the common case.
 */
export type BrokerIndexEntry = {
  slug: string;
  tradeName: string;
  /** Present only when the legal name differs from the trade name. */
  name?: string;
  city: string | null;
  sebiRegNo: string;
  type?: string;
};

export function toBrokerIndexEntry(broker: Broker): BrokerIndexEntry {
  const tradeName = resolveTradeName(broker.tradeName, broker.name);
  const entry: BrokerIndexEntry = {
    slug: broker.slug,
    tradeName,
    city: canonicalCity(broker.city),
    sebiRegNo: broker.sebiRegNo,
  };

  if (broker.name && broker.name !== tradeName) entry.name = broker.name;
  if (broker.type) entry.type = broker.type;

  return entry;
}

export function toBrokerIndex(brokers: Broker[]): BrokerIndexEntry[] {
  return brokers.map(toBrokerIndexEntry);
}

/** The legal name to display, falling back to the trade name. */
export function indexEntryLegalName(entry: BrokerIndexEntry): string {
  return entry.name ?? entry.tradeName;
}
