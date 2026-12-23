import BrokersDirectory from "@/components/listings/BrokersDirectory";
import { createPageMetadata } from "@/lib/metadata";
import { brokers } from "@/lib/listings";

export const metadata = createPageMetadata({
  title: `SEBI Registered Stock Brokers List: ${brokers.length} Recorded Entries`,
  description: `Browse ${brokers.length} recorded stock-broker entries from SEBI's 21 August 2026 equity-segment source. Search by name or registration number, then check SEBI's current record.`,
  pathname: "/brokers",
});

export default function BrokersPage() {
  return <BrokersDirectory page={1} />;
}
