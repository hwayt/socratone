import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Loader2, Crown, Users, CreditCard, FileText, Lock, Unlock, TrendingUp, Calendar, Banknote } from "lucide-react";
import { toast } from "sonner";
import { CoursePricingSettings } from "./CoursePricingSettings";
import { CourseDiscountCodes } from "./CourseDiscountCodes";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

interface CourseDocument {
  id: string;
  title: string;
  requires_subscription: boolean;
}

interface TopicDocument {
  id: string;
  title: string;
  requires_subscription: boolean;
  topic_id: string;
}

interface Topic {
  id: string;
  name: string;
}

interface Subscriber {
  id: string;
  status: string;
  current_period_end: string | null;
  current_period_start: string | null;
  created_at: string | null;
  price_cents: number | null;
  billing_interval: string | null;
  plan: {
    billing_interval: string;
    price_cents: number;
  } | null;
  profile: {
    name: string;
    email: string;
  } | null;
}

interface CourseMonetizationProps {
  courseId: string;
  onUpdate?: () => void;
}

export function CourseMonetization({ courseId, onUpdate }: CourseMonetizationProps) {
  const [loading, setLoading] = useState(true);
  const [courseDocuments, setCourseDocuments] = useState<CourseDocument[]>([]);
  const [topicDocuments, setTopicDocuments] = useState<TopicDocument[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [subscribers, setSubscribers] = useState<Subscriber[]>([]);
  const [isPaid, setIsPaid] = useState(false);
  const [monthlyRevenue, setMonthlyRevenue] = useState(0);
  const [annualRevenue, setAnnualRevenue] = useState(0);
  const [totalRevenue, setTotalRevenue] = useState(0);
  const [courseMonthlyPrice, setCourseMonthlyPrice] = useState(0);
  const [courseAnnualPrice, setCourseAnnualPrice] = useState(0);

  useEffect(() => {
    loadData();
  }, [courseId]);

  const loadData = async () => {
    try {
      setLoading(true);

      // Load course info including pricing
      const { data: courseData } = await supabase
        .from("courses")
        .select("is_paid, monthly_price_cents, annual_price_cents")
        .eq("id", courseId)
        .single();

      setIsPaid(courseData?.is_paid || false);
      setCourseMonthlyPrice((courseData?.monthly_price_cents || 0) / 100);
      setCourseAnnualPrice((courseData?.annual_price_cents || 0) / 100);

      // Load course documents
      const { data: courseDocs } = await supabase
        .from("course_documents")
        .select("id, title, requires_subscription")
        .eq("course_id", courseId)
        .order("display_order");

      setCourseDocuments(courseDocs || []);

      // Load topics
      const { data: topicsData } = await supabase
        .from("topics")
        .select("id, name")
        .eq("course_id", courseId)
        .order("display_order");

      setTopics(topicsData || []);

      // Load topic documents
      if (topicsData && topicsData.length > 0) {
        const topicIds = topicsData.map(t => t.id);
        const { data: topicDocs } = await supabase
          .from("topic_documents")
          .select("id, title, requires_subscription, topic_id")
          .in("topic_id", topicIds)
          .order("display_order");

        setTopicDocuments(topicDocs || []);
      }

      // Load subscribers with a simpler query that doesn't rely on plan_id
      const { data: subs } = await supabase
        .from("user_subscriptions")
        .select(`
          id,
          status,
          current_period_end,
          current_period_start,
          created_at,
          plan_id,
          user_id,
          price_cents,
          billing_interval
        `)
        .eq("course_id", courseId)
        .order("created_at", { ascending: false });

      // Fetch profiles separately to avoid RLS issues
      const userIds = (subs || []).map(s => s.user_id);
      let profilesMap: Record<string, { name: string; email: string }> = {};
      
      if (userIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, name, email")
          .in("id", userIds);
        
        if (profiles) {
          profilesMap = profiles.reduce((acc, p) => {
            acc[p.id] = { name: p.name, email: p.email };
            return acc;
          }, {} as Record<string, { name: string; email: string }>);
        }
      }

      // Fetch plans if any subscription has a plan_id
      const planIds = (subs || []).filter(s => s.plan_id).map(s => s.plan_id);
      let plansMap: Record<string, { billing_interval: string; price_cents: number }> = {};
      
      if (planIds.length > 0) {
        const { data: plans } = await supabase
          .from("subscription_plans")
          .select("id, billing_interval, price_cents")
          .in("id", planIds);
        
        if (plans) {
          plansMap = plans.reduce((acc, p) => {
            acc[p.id] = { billing_interval: p.billing_interval, price_cents: p.price_cents };
            return acc;
          }, {} as Record<string, { billing_interval: string; price_cents: number }>);
        }
      }

      // Transform subscriptions with profile and plan data
      const transformedSubs: Subscriber[] = (subs || []).map((sub: any) => ({
        id: sub.id,
        status: sub.status,
        current_period_end: sub.current_period_end,
        current_period_start: sub.current_period_start,
        created_at: sub.created_at,
        price_cents: sub.price_cents,
        billing_interval: sub.billing_interval,
        plan: sub.plan_id ? plansMap[sub.plan_id] || null : null,
        profile: profilesMap[sub.user_id] || null,
      }));

      setSubscribers(transformedSubs);

      // Calculate revenue from active subscriptions
      // Priority: 1) stored price_cents on subscription, 2) plan price, 3) current course price (fallback)
      const activeSubs = transformedSubs.filter(s => s.status === "active");
      let monthlyRev = 0;
      let annualRev = 0;

      activeSubs.forEach(sub => {
        // First try to use the stored price on the subscription itself
        if (sub.price_cents !== null && sub.billing_interval) {
          const amount = sub.price_cents / 100;
          if (sub.billing_interval === "month") {
            monthlyRev += amount;
          } else if (sub.billing_interval === "year") {
            annualRev += amount;
          }
        } else if (sub.plan) {
          // Fall back to plan price
          const amount = sub.plan.price_cents / 100;
          if (sub.plan.billing_interval === "month") {
            monthlyRev += amount;
          } else if (sub.plan.billing_interval === "year") {
            annualRev += amount;
          }
        } else {
          // Last resort - infer from subscription period and use current course price
          // This only applies to legacy subscriptions without stored prices
          const start = sub.current_period_start ? new Date(sub.current_period_start) : null;
          const end = sub.current_period_end ? new Date(sub.current_period_end) : null;
          
          if (start && end) {
            const daysDiff = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
            if (daysDiff > 60) {
              // Annual subscription (more than 60 days)
              annualRev += courseData?.annual_price_cents ? courseData.annual_price_cents / 100 : 0;
            } else {
              // Monthly subscription
              monthlyRev += courseData?.monthly_price_cents ? courseData.monthly_price_cents / 100 : 0;
            }
          }
        }
      });

      setMonthlyRevenue(monthlyRev);
      setAnnualRevenue(annualRev);

      // Total revenue (estimate). The app stores no invoice amounts, so for every subscription that
      // has paid (not trialing) we take its price and multiply by the billing periods it has run:
      // up to now while it is live, up to the end of the paid period once it has ended.
      const now = Date.now();
      const DAY = 86400000;
      let total = 0;
      transformedSubs.forEach(sub => {
        if (sub.status === "trialing") return;
        let cents: number | null = null;
        let interval: string | null = null;
        if (sub.price_cents !== null) {
          cents = sub.price_cents;
          interval = sub.billing_interval;
        } else if (sub.plan) {
          cents = sub.plan.price_cents;
          interval = sub.plan.billing_interval;
        }
        if (cents === null || cents <= 0) return;
        if (interval !== "month" && interval !== "year") {
          total += cents / 100; // one-time purchase: counted once
          return;
        }
        const startMs = sub.created_at ? new Date(sub.created_at).getTime() : NaN;
        if (Number.isNaN(startMs)) {
          total += cents / 100;
          return;
        }
        const live = ["active", "past_due"].includes(sub.status);
        const endMs = live
          ? now
          : Math.min(now, sub.current_period_end ? new Date(sub.current_period_end).getTime() : now);
        const periodDays = interval === "year" ? 365 : 30;
        const periods = Math.max(1, Math.ceil((endMs - startMs) / (periodDays * DAY)));
        total += (cents / 100) * periods;
      });
      setTotalRevenue(total);
    } catch (error) {
      console.error("Error loading monetization data:", error);
      toast.error("Failed to load monetization data");
    } finally {
      setLoading(false);
    }
  };

  const handleToggleCourseDoc = async (docId: string, requiresSubscription: boolean) => {
    try {
      const { error } = await supabase
        .from("course_documents")
        .update({ requires_subscription: requiresSubscription })
        .eq("id", docId);

      if (error) throw error;

      setCourseDocuments(prev =>
        prev.map(d => d.id === docId ? { ...d, requires_subscription: requiresSubscription } : d)
      );
      toast.success(requiresSubscription ? "Now requires subscription" : "Now free access");
    } catch (error) {
      console.error("Error updating document:", error);
      toast.error("Failed to update");
    }
  };

  const handleToggleTopicDoc = async (docId: string, requiresSubscription: boolean) => {
    try {
      const { error } = await supabase
        .from("topic_documents")
        .update({ requires_subscription: requiresSubscription })
        .eq("id", docId);

      if (error) throw error;

      setTopicDocuments(prev =>
        prev.map(d => d.id === docId ? { ...d, requires_subscription: requiresSubscription } : d)
      );
      toast.success(requiresSubscription ? "Now requires subscription" : "Now free access");
    } catch (error) {
      console.error("Error updating document:", error);
      toast.error("Failed to update");
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const activeSubscribers = subscribers.filter(s => s.status === "active").length;
  const totalSubscribers = subscribers.length;

  return (
    <div className="space-y-6">
      {/* Analytics Overview */}
      <div className="grid gap-4 md:grid-cols-3 lg:grid-cols-5">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Subscribers</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{activeSubscribers}</div>
            <p className="text-xs text-muted-foreground">
              {totalSubscribers} total all-time
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Revenue</CardTitle>
            <Banknote className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">£{totalRevenue.toFixed(2)}</div>
            <p className="text-xs text-muted-foreground">estimate, all-time</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Monthly Revenue</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">£{monthlyRevenue.toFixed(2)}</div>
            <p className="text-xs text-muted-foreground">from monthly plans</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Annual Revenue</CardTitle>
            <Calendar className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">£{annualRevenue.toFixed(2)}</div>
            <p className="text-xs text-muted-foreground">from annual plans</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Est. MRR</CardTitle>
            <CreditCard className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              £{(monthlyRevenue + (annualRevenue / 12)).toFixed(2)}
            </div>
            <p className="text-xs text-muted-foreground">monthly recurring</p>
          </CardContent>
        </Card>
      </div>

      {/* Pricing Settings */}
      <CoursePricingSettings courseId={courseId} onUpdate={() => { loadData(); onUpdate?.(); }} />

      {/* Discount Codes */}
      {isPaid && <CourseDiscountCodes courseId={courseId} />}

      {/* Document Access Controls */}
      {isPaid && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              <CardTitle>Free Content Controls</CardTitle>
            </div>
            <CardDescription>
              Control which documents are available for free vs require subscription
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Course Documents */}
            {courseDocuments.length > 0 && (
              <div className="space-y-3">
                <h4 className="font-medium text-sm flex items-center gap-2">
                  <FileText className="h-4 w-4" />
                  Course Documents
                </h4>
                <div className="space-y-2">
                  {courseDocuments.map(doc => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between p-3 rounded-lg border bg-card"
                    >
                      <div className="flex items-center gap-3">
                        {doc.requires_subscription ? (
                          <Lock className="h-4 w-4 text-amber-500" />
                        ) : (
                          <Unlock className="h-4 w-4 text-green-500" />
                        )}
                        <span className="font-medium">{doc.title}</span>
                        <Badge variant={doc.requires_subscription ? "secondary" : "outline"}>
                          {doc.requires_subscription ? "Subscribers only" : "Free"}
                        </Badge>
                      </div>
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Switch
                              checked={!doc.requires_subscription}
                              onCheckedChange={(checked) => handleToggleCourseDoc(doc.id, !checked)}
                            />
                          </TooltipTrigger>
                          <TooltipContent>
                            <p>{doc.requires_subscription ? "Make free" : "Require subscription"}</p>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Topic Documents */}
            {topics.length > 0 && topicDocuments.length > 0 && (
              <div className="space-y-3">
                <h4 className="font-medium text-sm flex items-center gap-2">
                  <FileText className="h-4 w-4" />
                  Topic Documents
                </h4>
                <Accordion type="multiple" className="w-full">
                  {topics.map(topic => {
                    const docs = topicDocuments.filter(d => d.topic_id === topic.id);
                    if (docs.length === 0) return null;

                    return (
                      <AccordionItem key={topic.id} value={topic.id}>
                        <AccordionTrigger className="text-sm">
                          {topic.name}
                          <Badge variant="outline" className="ml-2">
                            {docs.length} docs
                          </Badge>
                        </AccordionTrigger>
                        <AccordionContent>
                          <div className="space-y-2 pt-2">
                            {docs.map(doc => (
                              <div
                                key={doc.id}
                                className="flex items-center justify-between p-3 rounded-lg border bg-card"
                              >
                                <div className="flex items-center gap-3">
                                  {doc.requires_subscription ? (
                                    <Lock className="h-4 w-4 text-amber-500" />
                                  ) : (
                                    <Unlock className="h-4 w-4 text-green-500" />
                                  )}
                                  <span className="font-medium">{doc.title}</span>
                                  <Badge variant={doc.requires_subscription ? "secondary" : "outline"}>
                                    {doc.requires_subscription ? "Subscribers only" : "Free"}
                                  </Badge>
                                </div>
                                <TooltipProvider>
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <Switch
                                        checked={!doc.requires_subscription}
                                        onCheckedChange={(checked) => handleToggleTopicDoc(doc.id, !checked)}
                                      />
                                    </TooltipTrigger>
                                    <TooltipContent>
                                      <p>{doc.requires_subscription ? "Make free" : "Require subscription"}</p>
                                    </TooltipContent>
                                  </Tooltip>
                                </TooltipProvider>
                              </div>
                            ))}
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    );
                  })}
                </Accordion>
              </div>
            )}

            {courseDocuments.length === 0 && topicDocuments.length === 0 && (
              <p className="text-muted-foreground text-center py-4">
                No documents to manage. Add documents in the Content tab.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Subscribers List */}
      {subscribers.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Crown className="h-5 w-5 text-amber-500" />
              <CardTitle>Subscribers</CardTitle>
            </div>
            <CardDescription>
              All users who have subscribed to this course
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {subscribers.map(sub => (
                <div
                  key={sub.id}
                  className="flex items-center justify-between p-3 rounded-lg border bg-card"
                >
                  <div className="flex items-center gap-3">
                    <div>
                      <p className="font-medium">{sub.profile?.name || "Unknown"}</p>
                      <p className="text-sm text-muted-foreground">{sub.profile?.email}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 text-right">
                    <div>
                      <Badge variant={sub.status === "active" ? "default" : "secondary"}>
                        {sub.status}
                      </Badge>
                      {(() => {
                        // Priority: 1) stored price on subscription, 2) plan price, 3) infer from period
                        if (sub.price_cents !== null && sub.billing_interval) {
                          return (
                            <p className="text-sm text-muted-foreground mt-1">
                              £{(sub.price_cents / 100).toFixed(2)}/{sub.billing_interval === "month" ? "mo" : "yr"}
                            </p>
                          );
                        } else if (sub.plan) {
                          return (
                            <p className="text-sm text-muted-foreground mt-1">
                              £{(sub.plan.price_cents / 100).toFixed(2)}/{sub.plan.billing_interval === "month" ? "mo" : "yr"}
                            </p>
                          );
                        } else if (sub.current_period_start && sub.current_period_end) {
                          const start = new Date(sub.current_period_start);
                          const end = new Date(sub.current_period_end);
                          const daysDiff = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
                          const isAnnual = daysDiff > 60;
                          const price = isAnnual ? courseAnnualPrice : courseMonthlyPrice;
                          return (
                            <p className="text-sm text-muted-foreground mt-1">
                              £{price.toFixed(2)}/{isAnnual ? "yr" : "mo"}
                            </p>
                          );
                        }
                        return null;
                      })()}
                    </div>
                    {sub.current_period_end && (
                      <p className="text-xs text-muted-foreground">
                        Expires:{" "}
                        {new Date(sub.current_period_end).toLocaleDateString("en-GB")}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}