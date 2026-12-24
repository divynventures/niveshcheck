import historyData from "@/data/broker-history.json";

/**
 * The record trail: what each SEBI list said about a registration number, and
 * when.
 *
 * Built by scripts/import-sebi-brokers.py from the snapshots in
 * src/data/sources/ and nothing else, so it carries no editorial judgement and
 * cannot disagree with the files it was read from. It is the one file inside
 * src/data/ that a script writes; src/data/brokers.json still has no writer
 * but a person.
 *
 * A record's page prints two dates that are easy to confuse. "Last seen" is
 * the newest list the registration number appeared on. "Last checked" is the
 * newest list we hold, appeared on it or not — a number absent from it was
 * looked for and not found, which is a fact about the trail rather than about
 * any one record, so it is stored once.
 */

export type BrokerHistoryEventType =
  | "name_changed"
  | "address_changed"
  | "exchange_added"
  | "exchange_removed"
  | "absent_from_list"
  | "returned_to_list";

export type BrokerHistoryEvent = {
  /** The list date on which the change first shows, as YYYY-MM-DD. */
  on: string;
  type: BrokerHistoryEventType;
  /** Set on name_changed. */
  from?: string;
  to?: string;
  /** Set on exchange_added and exchange_removed. */
  exchange?: string;
};

/** A source value with the list date it was recorded from. */
export type BrokerSourceValue = {
  value: string;
  asOf: string;
};

export type BrokerHistoryRecord = {
  firstRecordedOn: string;
  lastSeenOn: string;
  source: {
    email?: BrokerSourceValue;
    phone?: BrokerSourceValue;
    /** The start of the registration's validity, as YYYY-MM-DD. */
    validFrom?: BrokerSourceValue;
    /**
     * Only ever set where a list gives an end date. Every record on every
     * list held so far reads "Perpetual", which is recorded as no end date.
     */
    validTo?: BrokerSourceValue;
  };
  /** Oldest first, as the trail was folded together. */
  events: BrokerHistoryEvent[];
};

type BrokerHistoryFile = {
  generatedBy: string;
  snapshots: string[];
  lastCheckedOn: string | null;
  recordCount: number;
  records: Record<string, BrokerHistoryRecord>;
};

const history = historyData as unknown as BrokerHistoryFile;

/** The newest SEBI list every registration number has been checked against. */
export const lastCheckedOn: string | null = history.lastCheckedOn;

/** Every list the trail has been folded through, oldest first. */
export const trailSnapshots: string[] = history.snapshots;

export function getBrokerHistory(
  registrationNumber: string
): BrokerHistoryRecord | undefined {
  return history.records[registrationNumber];
}
