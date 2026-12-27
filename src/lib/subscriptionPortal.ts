import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

/** "1 Dec 2027". Most users are in the UK. */
export function formatUkDate(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** One-time purchases are stored with a "payment_" id and never renew, so there is nothing to cancel. */
export function isOneTimePurchase(subscriptionId: string | null | undefined): boolean {
  return !!subscriptionId?.startsWith("payment_");
}

/** What a subscriber sees next to the manage button. */
export function subscriptionStatusText(sub: { id: string; current_period_end: string; cancel_at_period_end: boolean }): string {
  const date = formatUkDate(sub.current_period_end);
  if (isOneTimePurchase(sub.id)) return `One-time purchase. Access until ${date}`;
  if (sub.cancel_at_period_end) return `Cancelled. Access until ${date}`;
  return `Renews ${date}. Cancel any time; you keep access until then.`;
}

export function manageSubscriptionLabel(cancelAtPeriodEnd: boolean): string {
  return cancelAtPeriodEnd ? "Manage subscription" : "Manage or cancel subscription";
}

/** Opens Stripe's billing portal for the customer behind this course's subscription, in a new tab. */
export async function openSubscriptionPortal(courseId: string): Promise<void> {
  try {
    const { data, error } = await supabase.functions.invoke("customer-portal", {
      body: { returnUrl: window.location.href, courseId },
    });
    if (error) throw error;
    if (!data?.url) throw new Error("No portal URL returned");
    window.open(data.url, "_blank");
  } catch (err) {
    console.error("Error opening customer portal:", err);
    toast.error("Could not open subscription management. Please contact support and we will cancel it for you.");
  }
}
