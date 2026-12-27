import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Lock, Sparkles } from 'lucide-react';
import { PricingDialog } from './PricingDialog';

interface CoursePaywallProps {
  courseId: string;
  courseTitle: string;
  monthlyPriceCents?: number;
  annualPriceCents?: number;
  freeTrialDays?: number;
  currency?: string;
  freeQuestionsCount?: number;
  totalQuestionsCount?: number;
  annualAutoRenew?: boolean;
}

export function CoursePaywall({
  courseId,
  courseTitle,
  monthlyPriceCents,
  annualPriceCents,
  freeTrialDays = 0,
  currency = 'gbp',
  freeQuestionsCount = 0,
  totalQuestionsCount = 0,
  annualAutoRenew = true,
}: CoursePaywallProps) {
  const [pricingOpen, setPricingOpen] = useState(false);

  const formatPrice = (cents: number) => {
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency: currency.toUpperCase(),
    }).format(cents / 100);
  };

  return (
    <>
      <Card className="border-2 border-dashed border-muted-foreground/25">
        <CardHeader className="text-center pb-2">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
            <Lock className="h-6 w-6 text-primary" />
          </div>
          <CardTitle className="text-xl">Premium Content</CardTitle>
          <CardDescription>
            Subscribe to access all questions and features in this course
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {totalQuestionsCount > 0 && (
            <div className="text-center text-sm text-muted-foreground">
              {freeQuestionsCount > 0 ? (
                <span>
                  You've accessed <span className="font-medium text-foreground">{freeQuestionsCount}</span> free preview questions. 
                  Subscribe to unlock all <span className="font-medium text-foreground">{totalQuestionsCount}</span> questions.
                </span>
              ) : (
                <span>
                  Unlock all <span className="font-medium text-foreground">{totalQuestionsCount}</span> questions in this course.
                </span>
              )}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            {monthlyPriceCents && (
              <div className="text-center">
                <div className="text-2xl font-bold">{formatPrice(monthlyPriceCents)}</div>
                <div className="text-xs text-muted-foreground">per month</div>
              </div>
            )}
            {monthlyPriceCents && annualPriceCents && (
              <div className="hidden sm:block text-muted-foreground">or</div>
            )}
            {annualPriceCents && (
              <div className="text-center">
                <div className="text-2xl font-bold">{formatPrice(annualPriceCents)}</div>
                <div className="text-xs text-muted-foreground">
                  {annualAutoRenew ? 'per year' : 'for one year'}
                </div>
                {!annualAutoRenew && (
                  <div className="text-xs text-primary font-medium mt-1">One-time payment</div>
                )}
              </div>
            )}
          </div>

          {freeTrialDays > 0 && (
            <div className="flex justify-center">
              <Badge variant="secondary" className="gap-1">
                <Sparkles className="h-3 w-3" />
                {freeTrialDays}-day free trial
              </Badge>
            </div>
          )}

          <Button 
            size="lg" 
            className="w-full" 
            onClick={() => setPricingOpen(true)}
          >
            View Plans & Subscribe
          </Button>

          <p className="text-xs text-center text-muted-foreground">
            {annualAutoRenew || monthlyPriceCents ? 'Cancel anytime. ' : ''}Secure payment via Stripe.
          </p>
        </CardContent>
      </Card>

      <PricingDialog
        open={pricingOpen}
        onOpenChange={setPricingOpen}
        courseId={courseId}
        courseTitle={courseTitle}
        monthlyPriceCents={monthlyPriceCents}
        annualPriceCents={annualPriceCents}
        freeTrialDays={freeTrialDays}
        currency={currency}
        annualAutoRenew={annualAutoRenew}
      />
    </>
  );
}
