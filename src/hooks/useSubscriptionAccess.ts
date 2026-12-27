import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';

interface Subscription {
  id: string;
  status: string;
  current_period_end: string;
  cancel_at_period_end: boolean;
}

interface SubscriptionAccessResult {
  hasAccess: boolean;
  isLoading: boolean;
  subscription: Subscription | null;
  isPaid: boolean;
  isFreePreview: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

export function useSubscriptionAccess(
  courseId: string | undefined,
  questionId?: string
): SubscriptionAccessResult {
  const [hasAccess, setHasAccess] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [isPaid, setIsPaid] = useState(false);
  const [isFreePreview, setIsFreePreview] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const checkAccess = useCallback(async () => {
    if (!courseId) {
      // Course not yet known (or not provided). Don't assume access.
      // IMPORTANT: Don't keep isLoading=true forever, or pages that wait on it will never render.
      setIsPaid(false);
      setIsFreePreview(false);
      setSubscription(null);
      setHasAccess(false);
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      setError(null);

      // Get current user
      const { data: { user } } = await supabase.auth.getUser();
      
      // Get course info
      const { data: course, error: courseError } = await supabase
        .from('courses')
        .select('is_paid, creator_id')
        .eq('id', courseId)
        .single();

      if (courseError) throw new Error('Course not found');

      // If course is free, grant access
      if (!course.is_paid) {
        setIsPaid(false);
        setHasAccess(true);
        setIsLoading(false);
        return;
      }

      setIsPaid(true);

      // If not logged in, no access to paid content
      if (!user) {
        setHasAccess(false);
        setIsLoading(false);
        return;
      }

      // Check if user is course admin or creator
      const { data: membership } = await supabase
        .from('course_members')
        .select('role')
        .eq('course_id', courseId)
        .eq('user_id', user.id)
        .maybeSingle(); // Most users have no membership row, which isn't an error

      if (membership?.role === 'course_admin' || membership?.role === 'creator' || course.creator_id === user.id) {
        setHasAccess(true);
        setIsLoading(false);
        return;
      }

      // Check if this specific question is a free preview
      if (questionId) {
        const { data: question } = await supabase
          .from('questions')
          .select('is_free_preview')
          .eq('id', questionId)
          .single();

        if (question?.is_free_preview) {
          setIsFreePreview(true);
          setHasAccess(true);
          setIsLoading(false);
          return;
        }
      }

      // Check subscription status via backend function first, then ALWAYS fall back to DB.
      // This ensures one-time purchases (and any temporary Stripe/API inconsistencies) still grant access.
      const fallbackToDb = async () => {
        const { data: dbSubscription } = await supabase
          .from('user_subscriptions')
          .select('*')
          .eq('user_id', user.id)
          .eq('course_id', courseId)
          .in('status', ['active', 'past_due']) // past_due keeps access until the period ends
          .gt('current_period_end', new Date().toISOString())
          .maybeSingle();

        if (dbSubscription) {
          setSubscription({
            id: dbSubscription.stripe_subscription_id || dbSubscription.id,
            status: dbSubscription.status,
            current_period_end: dbSubscription.current_period_end || '',
            cancel_at_period_end: dbSubscription.cancel_at_period_end || false,
          });
          setHasAccess(true);
          return true;
        }

        setSubscription(null);
        setHasAccess(false);
        return false;
      };

      const { data: checkResult, error: checkError } = await supabase.functions.invoke(
        'check-subscription',
        { body: { courseId } }
      );

      if (checkError) {
        console.error('Error checking subscription:', checkError);
        await fallbackToDb();
      } else if (checkResult?.subscribed) {
        setSubscription(checkResult.subscription ?? null);
        setHasAccess(true);
      } else {
        await fallbackToDb();
      }

    } catch (err) {
      console.error('Error checking subscription access:', err);
      setError(err instanceof Error ? err.message : 'Unknown error');
      setHasAccess(false);
    } finally {
      setIsLoading(false);
    }
  }, [courseId, questionId]);

  useEffect(() => {
    checkAccess();
  }, [checkAccess]);

  return {
    hasAccess,
    isLoading,
    subscription,
    isPaid,
    isFreePreview,
    error,
    refetch: checkAccess,
  };
}
