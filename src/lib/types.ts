/**
 * Why a record is no longer carried in the listings.
 *
 * Absent is the normal case: the registration is on SEBI's current list with
 * at least one equity-exchange membership. A record that gains a status keeps
 * its page, because the registration number is what people search for and the
 * page is the answer, but it leaves the directory, city and exchange listings
 * so it cannot be read as a current recommendation.
 */
export type BrokerStatus = "not_on_sebi_list" | "no_equity_exchange";

export interface Broker {
  id: string;
  name: string;
  tradeName: string;
  sebiRegNo: string;
  registrationSourceUrl: string;
  registrationReviewedAt: string;
  slug: string;
  address: string;
  city: string;
  state: string;
  phone?: string;
  email?: string;
  website?: string;
  segments?: string[];
  exchanges: string[];
  type?: "Discount" | "Full-service" | "Bank";
  description?: string;
  /** Set only when the record has left the listings; see BrokerStatus. */
  status?: BrokerStatus;
  /** The source list date that established the status, as YYYY-MM-DD. */
  statusAsOf?: string;
  /**
   * The last source list on which the registration appeared, as YYYY-MM-DD.
   * Set with status "not_on_sebi_list", so the page can say when the number
   * was last seen instead of claiming a list it is absent from.
   */
  lastListedOn?: string;
  /** The legal name SEBI carried before a rename, for "formerly known as". */
  previousName?: string;
}
