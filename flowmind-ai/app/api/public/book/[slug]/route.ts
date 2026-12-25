import { NextResponse } from "next/server";
import { z } from "zod";
import { fail } from "@/lib/api/guard";
import { afterBooking, createBooking, findBookingPage, freeSlots } from "@/lib/booking";
import { isDbConfigured } from "@/lib/db/config";
import { callerIp, rateLimited } from "@/lib/rate-limit";
import { requestOrigin } from "@/lib/request-origin";

export const dynamic = "force-dynamic";

const guestSchema = z.object({
  start: z.string().datetime(),
  name: z.string().trim().min(2, "Enter your name.").max(160),
  email: z.string().trim().toLowerCase().email("Enter a valid email.").max(255),
  notes: z.string().trim().max(2_000).default(""),
});

export async function GET(_request: Request, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const page = isDbConfigured() ? await findBookingPage(slug) : null;
  if (!page) return fail("This booking page is not available.", 404, "not_found");
  const slots = await freeSlots(page);
  return NextResponse.json({
    page: {
      title: page.title,
      description: page.description,
      durationMinutes: page.durationMinutes,
      location: page.location,
      timezone: page.timezone,
    },
    slots: slots.map((slot) => slot.toISOString()),
  });
}

export async function POST(request: Request, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  if (rateLimited(`book:${callerIp(request)}`, 5, 600) || rateLimited(`book-page:${slug}`, 60, 3600)) {
    return fail("Too many bookings. Please try again later.", 429, "rate_limited");
  }
  const page = isDbConfigured() ? await findBookingPage(slug) : null;
  if (!page) return fail("This booking page is not available.", 404, "not_found");
  const parsed = guestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the form.");

  const start = new Date(parsed.data.start);
  const booking = await createBooking(page, start, parsed.data);
  if (!booking) return fail("That time was just taken. Please pick another.", 409, "slot_taken");

  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || requestOrigin(request)).replace(/\/+$/, "");
  const { emailed } = await afterBooking(page, { ...booking, startsAt: start }, parsed.data, appUrl);
  return NextResponse.json({ ok: true, emailed, cancelUrl: `${appUrl}/book/cancel/${booking.cancelToken}` });
}
