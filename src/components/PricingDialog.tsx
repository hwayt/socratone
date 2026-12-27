import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Check, Loader2, Tag, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

interface PricingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courseId: string;
  courseTitle: string;
  monthlyPriceCents?: number;
  annualPriceCents?: number;
  freeTrialDays?: number;
  currency?: string;
  annualAutoRenew?: boolean;
}

export function PricingDialog({
  open,
  onOpenChange,
  courseId,
  courseTitle,
  monthlyPriceCents,
  annualPriceCents,
  freeTrialDays = 0,
  currency = 'gbp',
  annualAutoRenew = true,
}: PricingDialogProps) {
  const [loading, setLoading] = useState<'month' | 'year' | null>(null);
  const [discountCode, setDiscountCode] = useState('');
  const [showDiscountInput, setShowDiscountInput] = useState(false);

  const formatPrice = (cents: number) => {
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency: currency.toUpperCase(),
    }).format(cents / 100);
  };

  const calculateSavings = () => {
    if (!monthlyPriceCents || !annualPriceCents) return 0;
    const yearlyFromMonthly = monthlyPriceCents * 12;
    return Math.round(((yearlyFromMonthly - annualPriceCents) / yearlyFromMonthly) * 100);
  };

  const handleSubscribe = async (billingInterval: 'month' | 'year') => {
    try {
      setLoading(billingInterval);

      const body: any = { courseId, billingInterval };
      if (discountCode.trim()) {
        body.discountCode = discountCode.trim().toUpperCase();
      }

      const { data, error } = await supabase.functions.invoke('create-checkout-session', {
        body,
      });

      if (error) {
        // supabase-js hides the server's message behind "Edge Function returned a non-2xx status code"
        const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
        throw new Error(body?.error || error.message);
      }
      if (data?.error) throw new Error(data.error);
      if (!data?.url) throw new Error('No checkout URL returned');

      // Open checkout in new tab
      window.open(data.url, '_blank');
      onOpenChange(false);
    } catch (err: any) {
      console.error('Error creating checkout session:', err);
      toast.error(err.message || 'Failed to start checkout. Please try again.');
    } finally {
      setLoading(null);
    }
  };

  const savings = calculateSavings();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>Subscribe to {courseTitle}</DialogTitle>
          <DialogDescription>
            Choose a plan to get full access to all course content
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-4 sm:grid-cols-2">
          {/* Monthly Plan */}
          {monthlyPriceCents && (
            <Card className="relative">
              <CardHeader>
                <CardTitle className="text-lg">Monthly</CardTitle>
                <CardDescription>Pay month-to-month</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <span className="text-3xl font-bold">{formatPrice(monthlyPriceCents)}</span>
                  <span className="text-muted-foreground">/month</span>
                </div>
                
                <ul className="space-y-2 text-sm">
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-primary" />
                    Full course access
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-primary" />
                    All practice questions
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-primary" />
                    AI tutor support
                  </li>
                  {freeTrialDays > 0 && (
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-primary" />
                      {freeTrialDays}-day free trial
                    </li>
                  )}
                </ul>

                <Button 
                  className="w-full" 
                  onClick={() => handleSubscribe('month')}
                  disabled={loading !== null}
                >
                  {loading === 'month' ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  ) : null}
                  Subscribe Monthly
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Annual Plan */}
          {annualPriceCents && (
            <Card className="relative border-primary">
              {savings > 0 && (
                <Badge className="absolute -top-2 right-4">
                  Save {savings}%
                </Badge>
              )}
              {!annualAutoRenew && (
                <Badge variant="secondary" className="absolute -top-2 left-4">
                  One-time
                </Badge>
              )}
              <CardHeader>
                <CardTitle className="text-lg">Annual</CardTitle>
                <CardDescription>
                  {annualAutoRenew ? 'Best value' : 'One year access'}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <span className="text-3xl font-bold">{formatPrice(annualPriceCents)}</span>
                  <span className="text-muted-foreground">
                    {annualAutoRenew ? '/year' : ' for 1 year'}
                  </span>
                </div>
                
                <ul className="space-y-2 text-sm">
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-primary" />
                    Full course access for one year
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-primary" />
                    All practice questions
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-primary" />
                    AI tutor support
                  </li>
                  {!annualAutoRenew && (
                    <li className="flex items-center gap-2 text-primary font-medium">
                      <Check className="h-4 w-4" />
                      One-time payment (no auto-renewal)
                    </li>
                  )}
                  {freeTrialDays > 0 && annualAutoRenew && (
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-primary" />
                      {freeTrialDays}-day free trial
                    </li>
                  )}
                  {savings > 0 && (
                    <li className="flex items-center gap-2 text-primary font-medium">
                      <Check className="h-4 w-4" />
                      Save {formatPrice((monthlyPriceCents! * 12) - annualPriceCents)} per year
                    </li>
                  )}
                </ul>

                <Button 
                  className="w-full" 
                  onClick={() => handleSubscribe('year')}
                  disabled={loading !== null}
                >
                  {loading === 'year' ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  ) : null}
                  {annualAutoRenew ? 'Subscribe Annually' : 'Buy One Year Access'}
                </Button>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Discount Code */}
        <div className="border-t pt-4">
          {!showDiscountInput ? (
            <button
              type="button"
              className="text-sm text-primary hover:underline flex items-center gap-1"
              onClick={() => setShowDiscountInput(true)}
            >
              <Tag className="h-3 w-3" />
              Have a discount code?
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <Input
                placeholder="Enter code"
                value={discountCode}
                onChange={(e) => setDiscountCode(e.target.value.toUpperCase())}
                className="h-8 text-sm font-mono"
              />
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => {
                  setDiscountCode('');
                  setShowDiscountInput(false);
                }}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          )}
          {discountCode && (
            <p className="text-xs text-muted-foreground mt-1">
              Code "{discountCode}" will be applied at checkout
            </p>
          )}
        </div>

        <p className="text-xs text-center text-muted-foreground">
          {annualAutoRenew || monthlyPriceCents 
            ? "Cancel anytime. You'll have access until the end of your billing period."
            : "Secure payment via Stripe. Access expires after one year."
          }
        </p>
      </DialogContent>
    </Dialog>
  );
}
