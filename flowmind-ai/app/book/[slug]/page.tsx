import type { Metadata } from "next";
import { PublicBooking } from "@/components/bookings/public-booking";

export const metadata: Metadata = { title: "Book a time", robots: { index: false } };

export default async function BookPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  return <PublicBooking slug={slug} />;
}
