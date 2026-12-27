import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Loader2, PoundSterling, Save } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

interface CoursePricingSettingsProps {
  courseId: string;
  onUpdate?: () => void;
}

export function CoursePricingSettings({ courseId, onUpdate }: CoursePricingSettingsProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isPaid, setIsPaid] = useState(false);
  const [monthlyPrice, setMonthlyPrice] = useState('');
  const [annualPrice, setAnnualPrice] = useState('');
  const [freeTrialDays, setFreeTrialDays] = useState('0');
  const [annualAutoRenew, setAnnualAutoRenew] = useState(true);

  useEffect(() => {
    loadCourseSettings();
  }, [courseId]);

  const loadCourseSettings = async () => {
    try {
      setLoading(true);
      const { data: course, error } = await supabase
        .from('courses')
        .select('is_paid, monthly_price_cents, annual_price_cents, free_trial_days, annual_auto_renew')
        .eq('id', courseId)
        .single();

      if (error) throw error;

      setIsPaid(course.is_paid || false);
      setMonthlyPrice(course.monthly_price_cents ? (course.monthly_price_cents / 100).toString() : '');
      setAnnualPrice(course.annual_price_cents ? (course.annual_price_cents / 100).toString() : '');
      setFreeTrialDays((course.free_trial_days || 0).toString());
      setAnnualAutoRenew(course.annual_auto_renew !== false);
    } catch (err) {
      console.error('Error loading course settings:', err);
      toast.error('Failed to load pricing settings');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    try {
      setSaving(true);

      const monthlyPriceCents = monthlyPrice ? Math.round(parseFloat(monthlyPrice) * 100) : null;
      const annualPriceCents = annualPrice ? Math.round(parseFloat(annualPrice) * 100) : null;
      const trialDays = parseInt(freeTrialDays) || 0;

      // Get course title for Stripe product
      const { data: courseData } = await supabase
        .from('courses')
        .select('title')
        .eq('id', courseId)
        .single();

      let stripePriceIds: { monthlyPriceId?: string; annualPriceId?: string } = {};

      // Create Stripe prices if course is paid
      if (isPaid && (monthlyPriceCents || annualPriceCents)) {
        toast.info('Creating Stripe prices...');
        
        const { data: priceData, error: priceError } = await supabase.functions.invoke('create-course-prices', {
          body: {
            courseId,
            courseTitle: courseData?.title,
            monthlyPriceCents,
            annualPriceCents,
            freeTrialDays: trialDays,
            annualAutoRenew,
          },
        });

        if (priceError) {
          console.error('Stripe price creation error:', priceError);
          throw new Error('Failed to create Stripe prices');
        }

        if (priceData?.error) {
          throw new Error(priceData.error);
        }

        stripePriceIds = {
          monthlyPriceId: priceData?.monthlyPriceId,
          annualPriceId: priceData?.annualPriceId,
        };
      }

      // Update course
      const { error: courseError } = await supabase
        .from('courses')
        .update({
          is_paid: isPaid,
          monthly_price_cents: monthlyPriceCents,
          annual_price_cents: annualPriceCents,
          free_trial_days: trialDays,
          annual_auto_renew: annualAutoRenew,
        })
        .eq('id', courseId);

      if (courseError) throw courseError;

      // Create or update subscription plans
      if (isPaid) {
        // Monthly plan
        if (monthlyPriceCents && stripePriceIds.monthlyPriceId) {
          const { data: existingMonthly } = await supabase
            .from('subscription_plans')
            .select('id')
            .eq('course_id', courseId)
            .eq('billing_interval', 'month')
            .single();

          if (existingMonthly) {
            await supabase
              .from('subscription_plans')
              .update({
                price_cents: monthlyPriceCents,
                trial_days: trialDays,
                is_active: true,
                stripe_price_id: stripePriceIds.monthlyPriceId,
              })
              .eq('id', existingMonthly.id);
          } else {
            await supabase.from('subscription_plans').insert({
              course_id: courseId,
              name: 'Monthly',
              billing_interval: 'month',
              price_cents: monthlyPriceCents,
              trial_days: trialDays,
              stripe_price_id: stripePriceIds.monthlyPriceId,
            });
          }
        }

        // Annual plan
        if (annualPriceCents && stripePriceIds.annualPriceId) {
          const { data: existingAnnual } = await supabase
            .from('subscription_plans')
            .select('id')
            .eq('course_id', courseId)
            .eq('billing_interval', 'year')
            .single();

          if (existingAnnual) {
            await supabase
              .from('subscription_plans')
              .update({
                price_cents: annualPriceCents,
                trial_days: trialDays,
                is_active: true,
                stripe_price_id: stripePriceIds.annualPriceId,
              })
              .eq('id', existingAnnual.id);
          } else {
            await supabase.from('subscription_plans').insert({
              course_id: courseId,
              name: 'Annual',
              billing_interval: 'year',
              price_cents: annualPriceCents,
              trial_days: trialDays,
              stripe_price_id: stripePriceIds.annualPriceId,
            });
          }
        }
      } else {
        // Deactivate all plans if course is free
        await supabase
          .from('subscription_plans')
          .update({ is_active: false })
          .eq('course_id', courseId);
      }

      toast.success('Pricing settings saved');
      onUpdate?.();
    } catch (err) {
      console.error('Error saving pricing settings:', err);
      toast.error('Failed to save pricing settings');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <PoundSterling className="h-5 w-5" />
          Pricing Settings
        </CardTitle>
        <CardDescription>
          Configure subscription pricing for this course
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <Label htmlFor="is-paid">Enable Paid Course</Label>
            <p className="text-sm text-muted-foreground">
              When enabled, users must subscribe to access course content
            </p>
          </div>
          <Switch
            id="is-paid"
            checked={isPaid}
            onCheckedChange={setIsPaid}
          />
        </div>

        {isPaid && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="monthly-price">Monthly Price (£)</Label>
                <div className="relative">
                  <PoundSterling className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="monthly-price"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="9.99"
                    value={monthlyPrice}
                    onChange={(e) => setMonthlyPrice(e.target.value)}
                    className="pl-9"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="annual-price">Annual Price (£)</Label>
                <div className="relative">
                  <PoundSterling className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="annual-price"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="79.99"
                    value={annualPrice}
                    onChange={(e) => setAnnualPrice(e.target.value)}
                    className="pl-9"
                  />
                </div>
                {monthlyPrice && annualPrice && (
                  <p className="text-xs text-muted-foreground">
                    {Math.round(((parseFloat(monthlyPrice) * 12 - parseFloat(annualPrice)) / (parseFloat(monthlyPrice) * 12)) * 100)}% savings vs monthly
                  </p>
                )}
              </div>
            </div>

            {annualPrice && (
              <div className="flex items-center justify-between p-4 bg-muted/50 rounded-lg">
                <div className="space-y-0.5">
                  <Label htmlFor="annual-auto-renew">Annual Auto-Renewal</Label>
                  <p className="text-sm text-muted-foreground">
                    {annualAutoRenew 
                      ? "Annual subscriptions will automatically renew each year"
                      : "Annual subscriptions are one-time payments that expire after a year"
                    }
                  </p>
                </div>
                <Switch
                  id="annual-auto-renew"
                  checked={annualAutoRenew}
                  onCheckedChange={setAnnualAutoRenew}
                />
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="trial-days">Free Trial Days</Label>
              <Input
                id="trial-days"
                type="number"
                min="0"
                max="30"
                placeholder="0"
                value={freeTrialDays}
                onChange={(e) => setFreeTrialDays(e.target.value)}
                className="max-w-[120px]"
              />
              <p className="text-xs text-muted-foreground">
                Number of days users can access the course for free before being charged
              </p>
            </div>
          </>
        )}

        <Button onClick={handleSave} disabled={saving}>
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin mr-2" />
          ) : (
            <Save className="h-4 w-4 mr-2" />
          )}
          Save Pricing Settings
        </Button>
      </CardContent>
    </Card>
  );
}
