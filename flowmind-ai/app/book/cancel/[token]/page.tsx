import type { Metadata } from "next";
import { CancelBooking } from "@/components/bookings/cancel-booking";

export const metadata: Metadata = { title: "Cancel booking", robots: { index: false } };

export default async function CancelPage(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  return <CancelBooking token={token} />;
}
