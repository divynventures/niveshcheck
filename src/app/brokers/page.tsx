import BrokersDirectory from "@/components/listings/BrokersDirectory";
import { createPageMetadata } from "@/lib/metadata";
import { listedBrokers } from "@/lib/listings";
import { sourceListDateLabel } from "@/lib/source";

export const metadata = createPageMetadata({
  title: `SEBI Registered Stock Brokers List: ${listedBrokers.length} Recorded Entries`,
  description: `Browse ${listedBrokers.length} recorded stock-broker entries from SEBI's ${sourceListDateLabel} equity-segment source. Search by name or registration number, then check SEBI's current record.`,
  pathname: "/brokers",
});

export default function BrokersPage() {
  return <BrokersDirectory page={1} />;
}
