import { QUESTION_COLUMNS } from "@/lib/questionColumns";
import { withQuestionSecrets } from "@/lib/questionSecrets";
import { Suspense, lazy, useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useBackFallback } from "@/hooks/useGoBack";
import { supabase } from "@/integrations/supabase/client";
import { fetchInChunks } from "@/lib/chunkedIn";
import { fetchAllPages } from "@/lib/fetchAllPages";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { toast } from "sonner";
import { ArrowLeft, Users, FileCheck, BarChart3, Settings, Check, X, Edit, Flag, AlertCircle, FileText, Trash2, MessageSquare, Send, Loader2, Download, Plus, DollarSign, FileDown, GraduationCap, Crown, Pencil, Bot } from "lucide-react";
import { UserCourseManagementDialog } from "@/components/UserCourseManagementDialog";
import { BookletExportDialog } from "@/components/BookletExportDialog";
import { ContentRenderer } from "@/components/ContentRenderer";
import { UnreadComments } from "@/components/UnreadComments";

import { StarRating } from "@/components/StarRating";
import { AdminCourseManagement } from "@/components/AdminCourseManagement";
import { AIProviderSettings } from "@/components/AIProviderSettings";
import { formatDistanceToNow } from "date-fns";
import { getAdminUserRatingStats, type AdminUserRatingStats } from "@/lib/questionAccess";

const ApiCostAnalytics = lazy(() => import("@/components/ApiCostAnalytics").then((m) => ({ default: m.ApiCostAnalytics })));

interface UserCourse {
  course_id: string;
  course_title: string;
  role?: string; // 'course_admin' | 'creator' | 'student' for course_members
  is_member: boolean; // true if in course_members, false if just enrolled
}

interface Profile {
  id: string;
  name: string;
  email: string;
  role: string;
  created_at: string;
  requested_role?: string;
  user_courses?: UserCourse[];
}


// Subject interface removed - subjects deprecated

interface Topic {
  id: string;
  name: string;
  is_active: boolean;
  course_id?: string | null;
  courses?: { title: string };
  guide_text?: string;
}

interface AnalyticsData {
  total_users: number;
  total_attempts: number;
  total_questions: number;
  pending_submissions: number;
}

interface Question {
  id: string;
  title: string;
  question_text: string;
  model_answer: string;
  question_format: "plain" | "latex";
  answer_format: "plain" | "latex";
  difficulty_hint: number;
  status: string;
  topic_id: string;
  topics?: { name: string };
  notes_to_gpt?: string;
  parent_question_id?: string;
  part_number?: number;
  avg_time?: number;
  parts_count?: number;
  hints?: any;
  has_extract?: boolean;
  extract_content?: string | null;
  extract_time_minutes?: number | null;
}

interface QuestionReport {
  id: string;
  question_id: string;
  user_id: string | null;
  issue_description: string;
  status: string;
  created_at: string;
  resolved_at: string | null;
  admin_notes: string | null;
  questions?: { title: string; topic_id: string };
  profiles?: { name: string; email: string };
}

interface UserAnalytics {
  user_id: string;
  user_name: string;
  user_email: string;
  total_attempts: number;
  unique_questions: number;
  questions_reviewed: number;
  total_time_seconds: number;
  avg_difficulty: number | null;
  avg_quality: number | null;
  avg_confidence: number | null;
  last_activity: string | null;
  contribution_dialog_seen_at: string | null;
}

interface UserAttemptDetail {
  id: string;
  question_id: string;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number | null;
  transcript: string | null;
  questions: {
    title: string;
    topics: { name: string };
  };
  ratings: {
    difficulty: number | null;
    question_quality: number | null;
    confidence: number | null;
  }[];
}

const Admin = () => {
  const navigate = useNavigate();
  useBackFallback("/dashboard");
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string>("");
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [courses, setCourses] = useState<any[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [systemPrompt, setSystemPrompt] = useState<string>('');
  const [terminationPrompt, setTerminationPrompt] = useState<string>('');
  const [feedbackPrompt, setFeedbackPrompt] = useState<string>('');
  const [reports, setReports] = useState<QuestionReport[]>([]);
  const [topicCourseFilter, setTopicCourseFilter] = useState<string>('all');
  const [questionSubjectFilter, setQuestionSubjectFilter] = useState<string>('all');
  const [questionTopicFilter, setQuestionTopicFilter] = useState<string>('all');
  const [promptCourseFilter, setPromptCourseFilter] = useState<string>('all');
  const [promptTopicCourseFilter, setPromptTopicCourseFilter] = useState<string>('all');
  const [feedbackPromptCourseFilter, setFeedbackPromptCourseFilter] = useState<string>('all');
  const [feedbackPromptTopicCourseFilter, setFeedbackPromptTopicCourseFilter] = useState<string>('all');
  const [terminationPromptCourseFilter, setTerminationPromptCourseFilter] = useState<string>('all');
  const [terminationPromptTopicCourseFilter, setTerminationPromptTopicCourseFilter] = useState<string>('all');
  const [analytics, setAnalytics] = useState<AnalyticsData>({
    total_users: 0,
    total_attempts: 0,
    total_questions: 0,
    pending_submissions: 0,
  });
  const [deletingQuestionId, setDeletingQuestionId] = useState<string | null>(null);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const [userFeedback, setUserFeedback] = useState<any[]>([]);
  const [userAnalytics, setUserAnalytics] = useState<UserAnalytics[]>([]);
  const [selectedUser, setSelectedUser] = useState<UserAnalytics | null>(null);
  const [userAttemptDetails, setUserAttemptDetails] = useState<UserAttemptDetail[]>([]);
  const [studentFeedback, setStudentFeedback] = useState<any[]>([]);
  const [feedbackFilter, setFeedbackFilter] = useState<'all' | 'unmarked' | 'priority' | 'completed'>('all');
  const [studentReplyDialog, setStudentReplyDialog] = useState<{ open: boolean; feedbackId: string | null }>({ open: false, feedbackId: null });
  const [userFeedbackReplyDialog, setUserFeedbackReplyDialog] = useState<{ open: boolean; feedbackId: string | null }>({ open: false, feedbackId: null });
  const [replyText, setReplyText] = useState("");
  const [submittingReply, setSubmittingReply] = useState(false);
  const [studentFeedbackReplies, setStudentFeedbackReplies] = useState<Record<string, any[]>>({});
  const [userFeedbackReplies, setUserFeedbackReplies] = useState<Record<string, any[]>>({});
  const [latestAttempts, setLatestAttempts] = useState<UserAttemptDetail[]>([]);
  const [activityFilter, setActivityFilter] = useState<'all' | 'has-feedback'>('all');
  const [activityLimit, setActivityLimit] = useState(50);
  const [loadingMoreActivity, setLoadingMoreActivity] = useState(false);
  const [minWordCount, setMinWordCount] = useState<number>(0);
  const [displayLimit, setDisplayLimit] = useState<number>(20);
  const [courseManagementDialog, setCourseManagementDialog] = useState<{ open: boolean; userId: string; userName: string }>({ open: false, userId: '', userName: '' });

  useEffect(() => {
    checkAdminAuth();
  }, []);

  // Subscribe to realtime changes for ratings
  useEffect(() => {
    const channel = supabase
      .channel('admin-ratings-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'ratings'
        },
        (payload) => {
          // Reload latest attempts when ratings change
          loadLatestAttempts(displayLimit, activityFilter === 'has-feedback', minWordCount);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [displayLimit, activityFilter, minWordCount]);

  const checkAdminAuth = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        navigate("/auth");
        return;
      }

      setUserId(user.id);

      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .single();

      if (profile?.role !== "admin") {
        toast.error("Access denied. Admin privileges required.");
        navigate("/dashboard");
        return;
      }

      await loadAdminData();
    } catch (error) {
      console.error("Auth check error:", error);
      navigate("/auth");
    }
  };

  const loadAdminData = async () => {
    setLoading(true);
    try {
      await Promise.all([
        loadProfiles(),
        loadTopics(),
        loadCourses(),
        loadSystemPrompt(),
        loadQuestions(),
        loadAnalytics(),
        loadReports(),
        loadUserFeedback(),
        loadUserAnalytics(),
        loadStudentFeedback(),
        loadLatestAttempts(),
      ]);
    } catch (error) {
      console.error("Error loading admin data:", error);
      toast.error("Failed to load admin data");
    } finally {
      setLoading(false);
    }
  };

  const loadProfiles = async () => {
    const { data: profilesData } = await supabase
      .from("profiles")
      .select("*")
      .order("created_at", { ascending: false });
    
    if (!profilesData) {
      setProfiles([]);
      return;
    }

    // Fetch course memberships for all users
    const userIds = profilesData.map(p => p.id);
    
    const [membershipsResult, enrollmentsResult] = await Promise.all([
      supabase
        .from("course_members")
        .select("user_id, course_id, role, courses(title)"),
      supabase
        .from("course_enrollments")
        .select("user_id, course_id, courses(title)")
        .eq("status", "active")
    ]);

    const memberships = membershipsResult.data || [];
    const enrollments = enrollmentsResult.data || [];

    // Map courses to each user
    const profilesWithCourses = profilesData.map(profile => {
      const userMemberships = memberships.filter(m => m.user_id === profile.id);
      const userEnrollments = enrollments.filter(e => e.user_id === profile.id);
      
      const coursesMap = new Map<string, UserCourse>();
      
      // Add course memberships (admin/creator roles)
      userMemberships.forEach(m => {
        coursesMap.set(m.course_id, {
          course_id: m.course_id,
          course_title: (m.courses as any)?.title || 'Unknown',
          role: m.role,
          is_member: true,
        });
      });
      
      // Add enrollments (if not already a member)
      userEnrollments.forEach(e => {
        if (!coursesMap.has(e.course_id)) {
          coursesMap.set(e.course_id, {
            course_id: e.course_id,
            course_title: (e.courses as any)?.title || 'Unknown',
            is_member: false,
          });
        }
      });

      return {
        ...profile,
        user_courses: Array.from(coursesMap.values()),
      };
    });

    setProfiles(profilesWithCourses as Profile[]);
  };

  const loadTopics = async () => {
    const { data } = await supabase
      .from("topics")
      .select("*, courses(title)")
      .order("name");
    setTopics((data || []) as Topic[]);
  };

  const loadCourses = async () => {
    const { data } = await supabase
      .from("courses")
      .select("*")
      .order("title");
    setCourses(data || []);
  };

  const loadSystemPrompt = async () => {
    const [systemData, terminationData, feedbackData] = await Promise.all([
      (supabase as any)
        .from("settings")
        .select("value")
        .eq("key", "system_prompt")
        .maybeSingle(),
      (supabase as any)
        .from("settings")
        .select("value")
        .eq("key", "termination_prompt")
        .maybeSingle(),
      (supabase as any)
        .from("settings")
        .select("value")
        .eq("key", "feedback_prompt")
        .maybeSingle()
    ]);
    
    setSystemPrompt(systemData.data?.value || '');
    setTerminationPrompt(terminationData.data?.value || 'When the student reaches the correct answer, congratulate them and say exactly: "You\'ve got it! You can now move on to the next question." Then stop.');
    setFeedbackPrompt(feedbackData.data?.value || 'You are a tutor giving constructive feedback on a student\'s practice session. Keep it under 250 words.');
  };

  const loadQuestions = async () => {
    const { data: questionsData } = await supabase
      .from("questions")
      .select(`${QUESTION_COLUMNS}, topics(name)` as const)
      .order("title");
    
    if (!questionsData) {
      setQuestions([]);
      return;
    }

    // Fetch average times for all questions. Paged: a single select stops at 1,000 rows.
    // Rows without a duration were skipped below anyway, so they aren't fetched.
    const avgTimesData = await fetchAllPages((from, to) =>
      supabase
        .from("attempts")
        .select("question_id, duration_seconds")
        .not("duration_seconds", "is", null)
        .order("id")
        .range(from, to)
    ).catch((e) => {
      console.error("Error loading attempt durations:", e);
      return [] as { question_id: string; duration_seconds: number | null }[];
    });

    // Calculate average time and parts count for each question
    const avgTimeMap = new Map<string, { total: number; count: number }>();
    avgTimesData?.forEach(attempt => {
      if (attempt.duration_seconds) {
        const current = avgTimeMap.get(attempt.question_id) || { total: 0, count: 0 };
        avgTimeMap.set(attempt.question_id, {
          total: current.total + attempt.duration_seconds,
          count: current.count + 1
        });
      }
    });

    // Count parts for multi-part questions
    const partsCountMap = new Map<string, number>();
    questionsData.forEach(q => {
      if ((q as any).parent_question_id) {
        const parentId = (q as any).parent_question_id;
        partsCountMap.set(parentId, (partsCountMap.get(parentId) || 0) + 1);
      }
    });

    const enrichedQuestions = questionsData.map(q => {
      const avgData = avgTimeMap.get(q.id);
      return {
        ...q,
        avg_time: avgData ? Math.round(avgData.total / avgData.count) : undefined,
        parts_count: partsCountMap.get(q.id) || 0
      };
    });

    setQuestions(enrichedQuestions as any);
  };

  const loadAnalytics = async () => {
    const [users, attempts, questions, pending] = await Promise.all([
      supabase.from("profiles").select("id", { count: "exact", head: true }),
      supabase.from("attempts").select("id", { count: "exact", head: true }),
      supabase.from("questions").select("id", { count: "exact", head: true }),
      supabase.from("creator_submissions").select("id", { count: "exact", head: true }).eq("status", "pending"),
    ]);

    setAnalytics({
      total_users: users.count || 0,
      total_attempts: attempts.count || 0,
      total_questions: questions.count || 0,
      pending_submissions: pending.count || 0,
    });
  };

  const loadReports = async () => {
    const { data } = await supabase
      .from("question_reports")
      .select("*, questions(title, topic_id), profiles(name, email)")
      .order("created_at", { ascending: false });
    setReports((data as any) || []);
  };

  const loadUserFeedback = async () => {
    const { data } = await supabase
      .from("user_feedback")
      .select("*")
      .order("created_at", { ascending: false});
    setUserFeedback(data || []);

    // Load user feedback replies (including nested replies)
    if (data && data.length > 0) {
      const feedbackIds = data.map((f: any) => f.id);
      const repliesData = (
        await fetchInChunks<any>(feedbackIds, (batch) =>
          supabase
            .from("user_feedback_replies")
        .select(`
          id,
          feedback_id,
          reply_text,
          created_at,
          parent_reply_id,
          profiles (name, role)
        `)
        .in("feedback_id", batch)
        )
      ).sort((a: any, b: any) => String(a.created_at).localeCompare(String(b.created_at)));

      const repliesByFeedback: Record<string, any[]> = {};
      repliesData?.forEach((reply: any) => {
        if (!repliesByFeedback[reply.feedback_id]) {
          repliesByFeedback[reply.feedback_id] = [];
        }
        repliesByFeedback[reply.feedback_id].push(reply);
      });
      setUserFeedbackReplies(repliesByFeedback);
    }
  };

  const loadUserAnalytics = async () => {
    // Fetch all attempts with pagination (Supabase defaults to 1000)
    const fetchAllAttempts = async () => {
      const allAttempts: any[] = [];
      let from = 0;
      const batchSize = 1000;
      
      while (true) {
        const { data, error } = await supabase
          .from("attempts")
          .select(`
            id,
            user_id,
            question_id,
            duration_seconds,
            started_at,
            profiles!attempts_user_id_fkey(name, email, contribution_dialog_seen_at)
          `)
          .order("started_at", { ascending: false })
          .range(from, from + batchSize - 1);
        
        if (error || !data) break;
        allAttempts.push(...data);
        if (data.length < batchSize) break;
        from += batchSize;
      }
      return allAttempts;
    };

    // Rating averages come from the database (admin-only function), one row per user
    const [analyticsData, ratingStats] = await Promise.all([
      fetchAllAttempts(),
      getAdminUserRatingStats().catch((error) => {
        console.error("Error loading user rating stats:", error);
        return new Map<string, AdminUserRatingStats>();
      }),
    ]);

    if (!analyticsData.length) {
      setUserAnalytics([]);
      return;
    }

    // Aggregate data by user
    const userMap = new Map<string, any>();

    analyticsData.forEach((attempt: any) => {
      if (!userMap.has(attempt.user_id)) {
        userMap.set(attempt.user_id, {
          user_id: attempt.user_id,
          user_name: attempt.profiles?.name || 'Unknown',
          user_email: attempt.profiles?.email || 'N/A',
          contribution_dialog_seen_at: attempt.profiles?.contribution_dialog_seen_at || null,
          total_attempts: 0,
          unique_questions: new Set(),
          total_time_seconds: 0,
          last_activity: attempt.started_at
        });
      }

      const userData = userMap.get(attempt.user_id);
      userData.total_attempts += 1;
      userData.unique_questions.add(attempt.question_id);
      // Cap each attempt's duration at 30 minutes (1800 seconds) to avoid skewing from unrealistic values
      const cappedDuration = Math.min(attempt.duration_seconds || 0, 1800);
      userData.total_time_seconds += cappedDuration;

      if (!userData.last_activity || new Date(attempt.started_at) > new Date(userData.last_activity)) {
        userData.last_activity = attempt.started_at;
      }
    });

    // Convert to array and calculate averages
    const analyticsArray: UserAnalytics[] = Array.from(userMap.values()).map(user => {
      const stats = ratingStats.get(user.user_id);
      return {
        user_id: user.user_id,
        user_name: user.user_name,
        user_email: user.user_email,
        total_attempts: user.total_attempts,
        unique_questions: user.unique_questions.size,
        questions_reviewed: stats?.questions_reviewed ?? 0,
        total_time_seconds: user.total_time_seconds,
        avg_difficulty: stats?.avg_difficulty ?? null,
        avg_quality: stats?.avg_quality ?? null,
        avg_confidence: stats?.avg_confidence ?? null,
        last_activity: user.last_activity,
        contribution_dialog_seen_at: user.contribution_dialog_seen_at
      };
    });

    // Sort by total attempts descending
    analyticsArray.sort((a, b) => b.total_attempts - a.total_attempts);
    setUserAnalytics(analyticsArray);
  };

  const loadUserAttemptDetails = async (userId: string) => {
    // Fetch attempts
    const { data: attemptsData } = await supabase
      .from("attempts")
      .select(`
        id,
        question_id,
        started_at,
        ended_at,
        duration_seconds,
        transcript,
        questions!attempts_question_id_fkey(title, topics(name))
      `)
      .eq("user_id", userId)
      .order("started_at", { ascending: false });

    if (!attemptsData) {
      setUserAttemptDetails([]);
      return;
    }

    // Fetch ratings for these attempts
    const { data: ratingsData } = await supabase
      .from("ratings")
      .select("attempt_id, difficulty, question_quality, confidence, improvement_feedback, experience_text, ai_feedback_comments, attempts!inner(user_id)")
      .eq("attempts.user_id", userId);

    // Create a map of ratings by attempt_id
    const ratingsMap = new Map();
    if (ratingsData) {
      ratingsData.forEach((rating: any) => {
        ratingsMap.set(rating.attempt_id, rating);
      });
    }

    // Merge ratings into attempts
    const detailsWithRatings = attemptsData.map((attempt: any) => ({
      ...attempt,
      ratings: ratingsMap.has(attempt.id) ? [ratingsMap.get(attempt.id)] : []
    }));

    setUserAttemptDetails(detailsWithRatings);
  };

  const loadStudentFeedback = async () => {
    const { data } = await supabase
      .from("ratings")
      .select(`
        *,
        attempts!inner(
          user_id,
          started_at,
          question_id,
          questions!inner(
            title,
            topic_id,
            topics(name)
          ),
          profiles!attempts_user_id_fkey(name, email)
        )
      `)
      .or('improvement_feedback.not.is.null,experience_text.not.is.null,ai_feedback_comments.not.is.null')
      .order('created_at', { ascending: false });

    setStudentFeedback(data || []);

    // Load student feedback replies (including nested replies)
    if (data && data.length > 0) {
      const ratingIds = data.map((f: any) => f.id);
      const repliesData = (
        await fetchInChunks<any>(ratingIds, (batch) =>
          supabase
            .from("student_feedback_replies")
        .select(`
          id,
          rating_id,
          reply_text,
          created_at,
          parent_reply_id,
          profiles (name, role)
        `)
        .in("rating_id", batch)
        )
      ).sort((a: any, b: any) => String(a.created_at).localeCompare(String(b.created_at)));

      const repliesByRating: Record<string, any[]> = {};
      repliesData?.forEach((reply: any) => {
        if (!repliesByRating[reply.rating_id]) {
          repliesByRating[reply.rating_id] = [];
        }
        repliesByRating[reply.rating_id].push(reply);
      });
      setStudentFeedbackReplies(repliesByRating);
    }
  };

  const loadLatestAttempts = async (
    targetCount: number = 50,
    filterHasFeedback: boolean = false,
    filterMinWords: number = 0
  ) => {
    const batchSize = 100;
    let offset = 0;
    let filtered: any[] = [];
    let hasMore = true;

    while (filtered.length < targetCount && hasMore) {
      const { data } = await supabase
        .from("attempts")
        .select(`
          id,
          question_id,
          user_id,
          started_at,
          ended_at,
          duration_seconds,
          transcript,
          ai_feedback,
          ai_mode_enabled,
          questions(title, topics(name)),
          profiles(name, email),
          ratings(difficulty, question_quality, confidence, improvement_feedback, experience_text, ai_feedback_comments)
        `)
        .order("started_at", { ascending: false })
        .range(offset, offset + batchSize - 1);

      if (!data || data.length === 0) {
        hasMore = false;
        break;
      }

      const matching = data.filter((attempt: any) => {
        if (filterHasFeedback && !attempt.ai_feedback) return false;
        if (filterMinWords > 0) {
          if (!attempt.transcript) return false;
          try {
            const messages = JSON.parse(attempt.transcript);
            const userWords = messages
              .filter((m: any) => m.role === 'user')
              .map((m: any) => m.text || '')
              .join(' ')
              .split(/\s+/)
              .filter((w: string) => w.length > 0).length;
            if (userWords < filterMinWords) return false;
          } catch {
            return false;
          }
        }
        return true;
      });

      filtered = [...filtered, ...matching];
      offset += batchSize;

      if (data.length < batchSize) {
        hasMore = false;
      }
    }

    setLatestAttempts(filtered.slice(0, targetCount) as any);
  };

  const downloadAttemptsAsCsv = () => {
    const headers = ['Date', 'User', 'Email', 'Question', 'Topic', 'Duration (s)', 'Student Word Count', 'Has AI Feedback', 'Difficulty', 'Quality', 'Confidence', 'Transcript', 'AI Feedback'];
    const rows = latestAttempts.map((attempt: any) => {
      let wordCount = 0;
      let transcriptText = '';
      if (attempt.transcript) {
        try {
          const messages = JSON.parse(attempt.transcript);
          wordCount = messages
            .filter((m: any) => m.role === 'user')
            .map((m: any) => m.text || '')
            .join(' ')
            .split(/\s+/)
            .filter((w: string) => w.length > 0).length;
          transcriptText = messages.map((m: any) => `[${m.role}]: ${m.text || ''}`).join(' | ');
        } catch {}
      }
      const escapeCSV = (str: string) => `"${(str || '').replace(/"/g, '""').replace(/\n/g, ' ')}"`;
      return [
        new Date(attempt.started_at).toISOString(),
        attempt.profiles?.name || 'Unknown',
        attempt.profiles?.email || 'N/A',
        escapeCSV(attempt.questions?.title || 'Unknown'),
        attempt.questions?.topics?.name || 'Unknown',
        attempt.duration_seconds || '',
        wordCount,
        attempt.ai_feedback ? 'Yes' : 'No',
        attempt.ratings?.difficulty ?? '',
        attempt.ratings?.question_quality ?? '',
        attempt.ratings?.confidence ?? '',
        escapeCSV(transcriptText),
        escapeCSV(attempt.ai_feedback || '')
      ].join(',');
    });
    
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attempts-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLoadMoreActivity = async () => {
    setLoadingMoreActivity(true);
    await loadLatestAttempts(displayLimit, activityFilter === 'has-feedback', minWordCount);
    setLoadingMoreActivity(false);
  };

  const handleToggleFeedbackPriority = async (feedbackId: string, currentValue: boolean) => {
    try {
      const { error } = await supabase
        .from("ratings")
        .update({ admin_priority: !currentValue })
        .eq("id", feedbackId);

      if (error) throw error;

      toast.success(currentValue ? "Removed from priority" : "Marked as priority");
      await loadStudentFeedback();
    } catch (error) {
      console.error("Error toggling priority:", error);
      toast.error("Failed to update priority");
    }
  };

  const handleToggleFeedbackCompleted = async (feedbackId: string, currentValue: boolean) => {
    try {
      const { error } = await supabase
        .from("ratings")
        .update({ admin_completed: !currentValue })
        .eq("id", feedbackId);

      if (error) throw error;

      toast.success(currentValue ? "Marked as incomplete" : "Marked as completed");
      await loadStudentFeedback();
    } catch (error) {
      console.error("Error toggling completed:", error);
      toast.error("Failed to update status");
    }
  };

  const handleSubmitStudentFeedbackReply = async () => {
    if (!replyText.trim() || !studentReplyDialog.feedbackId) {
      toast.error("Please enter a reply");
      return;
    }

    setSubmittingReply(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      const { error } = await supabase.from("student_feedback_replies").insert({
        rating_id: studentReplyDialog.feedbackId,
        reply_text: replyText.trim(),
        replied_by: user.id,
      });

      if (error) throw error;

      toast.success("Reply sent successfully");
      setStudentReplyDialog({ open: false, feedbackId: null });
      setReplyText("");
      await loadStudentFeedback();
    } catch (error) {
      console.error("Error submitting reply:", error);
      toast.error("Failed to send reply");
    } finally {
      setSubmittingReply(false);
    }
  };

  const handleSubmitUserFeedbackReply = async () => {
    if (!replyText.trim() || !userFeedbackReplyDialog.feedbackId) {
      toast.error("Please enter a reply");
      return;
    }

    setSubmittingReply(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      const { error } = await supabase.from("user_feedback_replies").insert({
        feedback_id: userFeedbackReplyDialog.feedbackId,
        reply_text: replyText.trim(),
        replied_by: user.id,
      });

      if (error) throw error;

      toast.success("Reply sent successfully");
      setUserFeedbackReplyDialog({ open: false, feedbackId: null });
      setReplyText("");
      await loadUserFeedback();
    } catch (error) {
      console.error("Error submitting reply:", error);
      toast.error("Failed to send reply");
    } finally {
      setSubmittingReply(false);
    }
  };

  const handleUpdateFeedbackStatus = async (feedbackId: string, status: string, adminNotes?: string) => {
    try {
      const updates: any = { status, updated_at: new Date().toISOString() };
      if (adminNotes !== undefined) {
        updates.admin_notes = adminNotes;
      }

      const { error } = await supabase
        .from("user_feedback")
        .update(updates)
        .eq("id", feedbackId);

      if (error) throw error;

      toast.success("Feedback status updated");
      await loadUserFeedback();
    } catch (error) {
      console.error("Error updating feedback:", error);
      toast.error("Failed to update feedback");
    }
  };

  const handleUpdateReportStatus = async (reportId: string, status: string) => {
    try {
      const updates: any = { status };
      if (status === 'resolved') {
        updates.resolved_at = new Date().toISOString();
      }
      
      const { error } = await supabase
        .from("question_reports")
        .update(updates)
        .eq("id", reportId);

      if (error) throw error;

      toast.success("Report status updated successfully");
      await loadReports();
    } catch (error) {
      console.error("Error updating report:", error);
      toast.error("Failed to update report status");
    }
  };

  const handleUpdateReportNotes = async (reportId: string, notes: string) => {
    try {
      const { error } = await supabase
        .from("question_reports")
        .update({ admin_notes: notes })
        .eq("id", reportId);

      if (error) throw error;

      toast.success("Admin notes saved successfully");
      await loadReports();
    } catch (error) {
      console.error("Error saving notes:", error);
      toast.error("Failed to save admin notes");
    }
  };

  const handleRoleChange = async (userId: string, newRole: "student" | "creator" | "admin") => {
    try {
      // Update profiles table (for display/legacy)
      const { error: profileError } = await supabase
        .from("profiles")
        .update({ role: newRole })
        .eq("id", userId);

      if (profileError) throw profileError;

      // Sync user_roles table (for RLS policies)
      // First, remove existing roles for this user
      const { error: deleteError } = await supabase
        .from("user_roles")
        .delete()
        .eq("user_id", userId);

      if (deleteError) throw deleteError;

      // Then insert the new role
      const { error: insertError } = await supabase
        .from("user_roles")
        .insert({ user_id: userId, role: newRole });

      if (insertError) throw insertError;

      toast.success("Role updated successfully");
      await loadProfiles();
    } catch (error) {
      console.error("Error updating role:", error);
      toast.error("Failed to update role");
    }
  };

  // handleSubjectChange removed - subjects deprecated

  const handleDeleteQuestion = async (questionId: string) => {
    try {
      const { error } = await supabase
        .from("questions")
        .delete()
        .eq("id", questionId);

      if (error) throw error;

      toast.success("Question deleted successfully");
      setDeletingQuestionId(null);
      await loadQuestions();
      await loadAnalytics();
    } catch (error) {
      console.error("Error deleting question:", error);
      toast.error("Failed to delete question");
    }
  };

  const handleDeleteUser = async (userId: string) => {
    try {
      const { error } = await supabase
        .from("profiles")
        .delete()
        .eq("id", userId);

      if (error) throw error;

      toast.success("User deleted successfully");
      setDeletingUserId(null);
      await loadProfiles();
      await loadAnalytics();
    } catch (error) {
      console.error("Error deleting user:", error);
      toast.error("Failed to delete user");
    }
  };


  // handleToggleSubject removed - subjects deprecated

  const handleToggleTopic = async (topicId: string, isActive: boolean) => {
    try {
      const { error } = await supabase
        .from("topics")
        .update({ is_active: !isActive })
        .eq("id", topicId);

      if (error) throw error;

      toast.success("Topic updated successfully");
      await loadTopics();
    } catch (error) {
      console.error("Error updating topic:", error);
      toast.error("Failed to update topic");
    }
  };

  const handleUpdateSystemPrompt = async () => {
    try {
      const { error } = await (supabase as any)
        .from("settings")
        .update({ value: systemPrompt })
        .eq("key", "system_prompt");

      if (error) throw error;

      toast.success("System prompt updated successfully");
    } catch (error) {
      console.error("Error updating system prompt:", error);
      toast.error("Failed to update system prompt");
    }
  };

  const handleUpdateTerminationPrompt = async () => {
    try {
      // Check if termination_prompt exists, if not insert it
      const { data: existing } = await (supabase as any)
        .from("settings")
        .select("id")
        .eq("key", "termination_prompt")
        .maybeSingle();

      if (existing) {
        const { error } = await (supabase as any)
          .from("settings")
          .update({ value: terminationPrompt })
          .eq("key", "termination_prompt");
        if (error) throw error;
      } else {
        const { error } = await (supabase as any)
          .from("settings")
          .insert({ key: "termination_prompt", value: terminationPrompt });
        if (error) throw error;
      }

      toast.success("Termination prompt updated successfully");
    } catch (error) {
      console.error("Error updating termination prompt:", error);
      toast.error("Failed to update termination prompt");
    }
  };

  const handleUpdateFeedbackPrompt = async () => {
    try {
      // Check if feedback_prompt exists, if not insert it
      const { data: existing } = await (supabase as any)
        .from("settings")
        .select("id")
        .eq("key", "feedback_prompt")
        .maybeSingle();

      if (existing) {
        const { error } = await (supabase as any)
          .from("settings")
          .update({ value: feedbackPrompt })
          .eq("key", "feedback_prompt");
        if (error) throw error;
      } else {
        const { error } = await (supabase as any)
          .from("settings")
          .insert({ key: "feedback_prompt", value: feedbackPrompt });
        if (error) throw error;
      }

      toast.success("Feedback prompt updated successfully");
    } catch (error) {
      console.error("Error updating feedback prompt:", error);
      toast.error("Failed to update feedback prompt");
    }
  };

  const handleUpdateCoursePrompt = async (courseId: string, prompt: string) => {
    try {
      const { error } = await supabase
        .from("courses")
        .update({ subject_prompt: prompt })
        .eq("id", courseId);

      if (error) throw error;

      toast.success("Course prompt updated successfully");
      await loadCourses();
    } catch (error) {
      console.error("Error updating course prompt:", error);
      toast.error("Failed to update course prompt");
    }
  };

  const handleUpdateTopicPrompt = async (topicId: string, prompt: string) => {
    try {
      const { error } = await (supabase as any)
        .from("topics")
        .update({ topic_prompt: prompt })
        .eq("id", topicId);

      if (error) throw error;

      toast.success("Topic prompt updated successfully");
      await loadTopics();
    } catch (error) {
      console.error("Error updating topic prompt:", error);
      toast.error("Failed to update topic prompt");
    }
  };

  const handleUpdateTopicGuide = async (topicId: string, guide: string) => {
    try {
      const { error } = await supabase
        .from("topics")
        .update({ guide_text: guide } as any)
        .eq("id", topicId);

      if (error) throw error;

      toast.success("Topic guide updated successfully");
      await loadTopics();
    } catch (error) {
      console.error("Error updating topic guide:", error);
      toast.error("Failed to update topic guide");
    }
  };

  const handleUpdateCourseFeedbackPrompt = async (courseId: string, prompt: string) => {
    try {
      const { error } = await supabase
        .from("courses")
        .update({ feedback_subject_prompt: prompt })
        .eq("id", courseId);

      if (error) throw error;

      toast.success("Course feedback prompt updated successfully");
      await loadCourses();
    } catch (error) {
      console.error("Error updating course feedback prompt:", error);
      toast.error("Failed to update course feedback prompt");
    }
  };

  const handleUpdateTopicFeedbackPrompt = async (topicId: string, prompt: string) => {
    try {
      const { error } = await (supabase as any)
        .from("topics")
        .update({ feedback_topic_prompt: prompt })
        .eq("id", topicId);

      if (error) throw error;

      toast.success("Topic feedback prompt updated successfully");
      await loadTopics();
    } catch (error) {
      console.error("Error updating topic feedback prompt:", error);
      toast.error("Failed to update topic feedback prompt");
    }
  };

  const handleUpdateCourseTerminationPrompt = async (courseId: string, prompt: string) => {
    try {
      const { error } = await supabase
        .from("courses")
        .update({ termination_subject_prompt: prompt })
        .eq("id", courseId);

      if (error) throw error;

      toast.success("Course termination prompt updated successfully");
      await loadCourses();
    } catch (error) {
      console.error("Error updating course termination prompt:", error);
      toast.error("Failed to update course termination prompt");
    }
  };

  const handleUpdateTopicTerminationPrompt = async (topicId: string, prompt: string) => {
    try {
      const { error } = await (supabase as any)
        .from("topics")
        .update({ termination_topic_prompt: prompt })
        .eq("id", topicId);

      if (error) throw error;

      toast.success("Topic termination prompt updated successfully");
      await loadTopics();
    } catch (error) {
      console.error("Error updating topic termination prompt:", error);
      toast.error("Failed to update topic termination prompt");
    }
  };

  const downloadAllQuestionsAsTxt = async () => {
    try {
      const { data: questionRows, error } = await supabase
        .from("questions")
        .select(`${QUESTION_COLUMNS}, topics(name)` as const)
        .order("created_at", { ascending: false });

      if (error) throw error;

      if (!questionRows || questionRows.length === 0) {
        toast.info("No questions to download");
        return;
      }

      // model_answer / hints / notes_to_gpt come from the server (admins get all of them)
      const questions = await withQuestionSecrets(questionRows as any[]);

      const parentQuestions = questions.filter(q => !q.parent_question_id);
      const childQuestions = questions.filter(q => q.parent_question_id);

      let content = `ALL QUESTIONS\n`;
      content += `${'='.repeat(60)}\n`;
      content += `Total: ${parentQuestions.length} questions\n`;
      content += `Downloaded: ${new Date().toLocaleString()}\n\n`;

      parentQuestions.forEach((question, index) => {
        const topicName = (question.topics as any)?.name || '';

        content += `\n${'#'.repeat(60)}\n`;
        content += `QUESTION ${index + 1}: ${question.title || 'Untitled'}\n`;
        content += `${'#'.repeat(60)}\n\n`;
        content += `Topic: ${topicName || 'None'}\n`;
        content += `Difficulty: ${question.difficulty_hint || 'N/A'}/5\n\n`;

        if (question.has_extract) {
          content += `--- EXTRACT ---\n`;
          if (question.extract_content) content += `Content:\n${question.extract_content}\n\n`;
          if (question.extract_url) content += `URL: ${question.extract_url}\n`;
          if (question.extract_description) content += `Description: ${question.extract_description}\n`;
          if (question.extract_time_minutes) content += `Reading Time: ${question.extract_time_minutes} minutes\n`;
          if (question.extract_instructions) content += `Instructions: ${question.extract_instructions}\n`;
          content += `\n`;
        }

        const children = childQuestions.filter(c => c.parent_question_id === question.id);
        
        if (children.length > 0) {
          if (question.question_text) {
            content += `--- SHARED QUESTION TEXT (${question.question_format || 'plain'}) ---\n`;
            content += `${question.question_text}\n\n`;
          }

          children.sort((a, b) => (a.part_number || 0) - (b.part_number || 0));
          children.forEach(part => {
            content += `--- PART ${part.part_number} ---\n\n`;
            content += `Question (${part.question_format || 'plain'}):\n${part.question_text || '(empty)'}\n\n`;

            const hints = Array.isArray(part.hints) ? part.hints.filter((h: any) => h.text?.trim()) : [];
            if (hints.length > 0) {
              content += `Hints:\n`;
              hints.forEach((hint: any, i: number) => {
                content += `  ${i + 1}. (${hint.format || 'plain'}) ${hint.text}\n`;
              });
              content += `\n`;
            }

            content += `Model Answer (${part.answer_format || 'plain'}):\n${part.model_answer || '(empty)'}\n\n`;
            if (part.notes_to_gpt) content += `Notes to GPT:\n${part.notes_to_gpt}\n\n`;
          });
        } else {
          content += `--- QUESTION (${question.question_format || 'plain'}) ---\n`;
          content += `${question.question_text || '(empty)'}\n\n`;

          const hints = Array.isArray(question.hints) ? question.hints.filter((h: any) => h.text?.trim()) : [];
          if (hints.length > 0) {
            content += `--- HINTS ---\n`;
            hints.forEach((hint: any, i: number) => {
              content += `${i + 1}. (${hint.format || 'plain'}) ${hint.text}\n`;
            });
            content += `\n`;
          }

          content += `--- MODEL ANSWER (${question.answer_format || 'plain'}) ---\n`;
          content += `${question.model_answer || '(empty)'}\n\n`;

          if (question.notes_to_gpt) content += `--- NOTES TO GPT ---\n${question.notes_to_gpt}\n\n`;
        }
      });

      const blob = new Blob([content], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `all_questions_${new Date().toISOString().split('T')[0]}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      
      toast.success(`Downloaded ${parentQuestions.length} questions`);
    } catch (error) {
      console.error("Error downloading questions:", error);
      toast.error("Failed to download questions");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading admin dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b bg-card sticky top-0 z-10">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4 pl-24">
              <div>
                <h1 className="text-2xl font-bold">Admin Dashboard</h1>
                <p className="text-sm text-muted-foreground">Manage users, content, and view analytics</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={downloadAllQuestionsAsTxt}>
                <Download className="h-4 w-4 mr-2" />
                Download All Questions
              </Button>
              <Button variant="outline" asChild>
                <Link to="/question-feedback">
                  <BarChart3 className="h-4 w-4 mr-2" />
                  Question Feedback
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        {/* Analytics Cards */}
        <div className="grid gap-4 md:grid-cols-4 mb-8 analytics-card">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Users</CardTitle>
              <Users className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{analytics.total_users}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Questions</CardTitle>
              <FileCheck className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{analytics.total_questions}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Attempts</CardTitle>
              <BarChart3 className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{analytics.total_attempts}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Pending Reviews</CardTitle>
              <Settings className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{analytics.pending_submissions}</div>
            </CardContent>
          </Card>
        </div>

        {/* Unread Comments Section */}
        {userId && (
          <div className="mb-6">
            <UnreadComments userId={userId} isAdmin={true} />
          </div>
        )}

        {/* Tabs */}
        <Tabs defaultValue="users" className="space-y-4">
          <TabsList>
            <TabsTrigger value="users" className="users-admin-tab">Users</TabsTrigger>
            <TabsTrigger value="user-analytics">User Analytics</TabsTrigger>
            <TabsTrigger value="latest-activity">Latest Activity</TabsTrigger>
            <TabsTrigger value="student-feedback">
              Student Feedback
              {studentFeedback.filter(f => !f.admin_completed).length > 0 && (
                <Badge variant="default" className="ml-2">
                  {studentFeedback.filter(f => !f.admin_completed).length}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="reports" className="reports-admin-tab">
              Reports
              {reports.filter(r => r.status === 'open').length > 0 && (
                <Badge variant="destructive" className="ml-2">
                  {reports.filter(r => r.status === 'open').length}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="questions" className="questions-admin-tab">Questions</TabsTrigger>
            <TabsTrigger value="topics">Topics</TabsTrigger>
            <TabsTrigger value="prompts">Tutor Prompts</TabsTrigger>
            <TabsTrigger value="feedback-prompts">Feedback Prompts</TabsTrigger>
            <TabsTrigger value="termination-prompts">Termination Prompts</TabsTrigger>
            <TabsTrigger value="user-feedback">
              User Feedback
              {userFeedback.filter(f => f.status === 'pending').length > 0 && (
                <Badge variant="default" className="ml-2">
                  {userFeedback.filter(f => f.status === 'pending').length}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="api-costs">
              <DollarSign className="h-4 w-4 mr-1" />
              API Costs
            </TabsTrigger>
            <TabsTrigger value="courses">
              <GraduationCap className="h-4 w-4 mr-1" />
              Courses
            </TabsTrigger>
            <TabsTrigger value="ai-settings">
              <Bot className="h-4 w-4 mr-1" />
              AI Settings
            </TabsTrigger>
          </TabsList>

          {/* API Costs Tab */}
          <TabsContent value="api-costs">
            <Card>
              <CardContent className="pt-6">
                <Suspense fallback={<Loader2 className="h-5 w-5 animate-spin" />}><ApiCostAnalytics /></Suspense>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Courses Tab */}
          <TabsContent value="courses">
            <AdminCourseManagement />
          </TabsContent>

          {/* AI Settings Tab */}
          <TabsContent value="ai-settings">
            <AIProviderSettings />
          </TabsContent>

          {/* Users Tab */}
          <TabsContent value="users">
            <Card>
              <CardHeader>
                <CardTitle>User Management</CardTitle>
                <CardDescription>View and manage user roles</CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Email</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Courses</TableHead>
                      <TableHead>Requested Role</TableHead>
                      <TableHead>Joined</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {profiles.map((profile) => (
                      <TableRow key={profile.id}>
                        <TableCell className="font-medium">{profile.name}</TableCell>
                        <TableCell>{profile.email}</TableCell>
                        <TableCell>
                          <Badge variant={profile.role === "admin" ? "default" : "secondary"}>
                            {profile.role}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            {profile.user_courses && profile.user_courses.length > 0 ? (
                              <div className="flex flex-wrap gap-1 max-w-xs">
                                {profile.user_courses.map((uc) => (
                                  <Badge 
                                    key={uc.course_id} 
                                    variant={uc.is_member ? "default" : "outline"}
                                    className="text-xs"
                                    title={uc.is_member ? `Role: ${uc.role}` : 'Enrolled'}
                                  >
                                    {uc.course_title.length > 20 
                                      ? uc.course_title.substring(0, 20) + '...' 
                                      : uc.course_title}
                                    {uc.is_member && uc.role === 'course_admin' && (
                                      <Crown className="h-3 w-3 ml-1 inline" />
                                    )}
                                  </Badge>
                                ))}
                              </div>
                            ) : (
                              <span className="text-muted-foreground text-sm">No courses</span>
                            )}
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 shrink-0"
                              onClick={() => setCourseManagementDialog({ open: true, userId: profile.id, userName: profile.name })}
                            >
                              <Pencil className="h-3 w-3" />
                            </Button>
                          </div>
                        </TableCell>
                        <TableCell>
                          {profile.requested_role && (
                            <Badge variant="outline">{profile.requested_role}</Badge>
                          )}
                        </TableCell>
                        <TableCell>{new Date(profile.created_at).toLocaleDateString()}</TableCell>
                        <TableCell>
                          <div className="flex gap-2">
                            <Select
                              value={profile.role}
                              onValueChange={(value: "student" | "creator" | "admin") => handleRoleChange(profile.id, value)}
                            >
                              <SelectTrigger className="w-32">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="student">Student</SelectItem>
                                <SelectItem value="creator">Creator</SelectItem>
                                <SelectItem value="admin">Admin</SelectItem>
                              </SelectContent>
                            </Select>
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={() => setDeletingUserId(profile.id)}
                              disabled={profile.id === userId}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          {/* User Analytics Tab */}
          <TabsContent value="user-analytics">
            <Card>
              <CardHeader>
                <CardTitle>User Analytics</CardTitle>
                <CardDescription>View detailed analytics for each user's activity</CardDescription>
              </CardHeader>
              <CardContent>
                {/* Summary Row */}
                {userAnalytics.length > 0 && (
                  <div className="mb-6 p-4 bg-muted/50 rounded-lg border">
                    <h3 className="font-semibold mb-3 text-sm">Summary</h3>
                    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4">
                      <div>
                        <p className="text-xs text-muted-foreground">Active Users</p>
                        <p className="text-lg font-bold">{userAnalytics.length} / {analytics.total_users}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Total Attempts</p>
                        <p className="text-lg font-bold">{userAnalytics.reduce((sum, u) => sum + u.total_attempts, 0)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Total Time</p>
                        <p className="text-lg font-bold">
                          {Math.floor(userAnalytics.reduce((sum, u) => sum + u.total_time_seconds, 0) / 3600)}h {Math.floor((userAnalytics.reduce((sum, u) => sum + u.total_time_seconds, 0) % 3600) / 60)}m
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Avg Difficulty</p>
                        <p className="text-lg font-bold">
                          {(() => {
                            const validUsers = userAnalytics.filter(u => u.avg_difficulty !== null);
                            return validUsers.length > 0 
                              ? (validUsers.reduce((sum, u) => sum + (u.avg_difficulty || 0), 0) / validUsers.length).toFixed(1)
                              : 'N/A';
                          })()}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Avg Quality</p>
                        <p className="text-lg font-bold">
                          {(() => {
                            const validUsers = userAnalytics.filter(u => u.avg_quality !== null);
                            return validUsers.length > 0 
                              ? (validUsers.reduce((sum, u) => sum + (u.avg_quality || 0), 0) / validUsers.length).toFixed(1)
                              : 'N/A';
                          })()}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Avg Confidence</p>
                        <p className="text-lg font-bold">
                          {(() => {
                            const validUsers = userAnalytics.filter(u => u.avg_confidence !== null);
                            return validUsers.length > 0 
                              ? (validUsers.reduce((sum, u) => sum + (u.avg_confidence || 0), 0) / validUsers.length).toFixed(1)
                              : 'N/A';
                          })()}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Seen Contribution</p>
                        <p className="text-lg font-bold">
                          {userAnalytics.filter(u => u.contribution_dialog_seen_at).length} / {userAnalytics.length}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>User</TableHead>
                      <TableHead>Email</TableHead>
                      <TableHead>Total Attempts</TableHead>
                      <TableHead>Unique Questions</TableHead>
                      <TableHead>Questions Reviewed</TableHead>
                      <TableHead>Total Time</TableHead>
                      <TableHead>Avg Difficulty</TableHead>
                      <TableHead>Avg Quality</TableHead>
                      <TableHead>Avg Confidence</TableHead>
                      <TableHead>Seen Contribution</TableHead>
                      <TableHead>Last Activity</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {userAnalytics.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={11} className="text-center text-muted-foreground">
                          No user activity data available
                        </TableCell>
                      </TableRow>
                    ) : (
                      userAnalytics.map((user) => (
                        <TableRow 
                          key={user.user_id} 
                          className="cursor-pointer hover:bg-muted/50"
                          onClick={() => {
                            setSelectedUser(user);
                            loadUserAttemptDetails(user.user_id);
                          }}
                        >
                          <TableCell className="font-medium">{user.user_name}</TableCell>
                          <TableCell>{user.user_email}</TableCell>
                          <TableCell>
                            <Badge variant="secondary">{user.total_attempts}</Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">{user.unique_questions}</Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant="default">{user.questions_reviewed}</Badge>
                          </TableCell>
                          <TableCell>
                            {Math.floor(user.total_time_seconds / 60)}m {user.total_time_seconds % 60}s
                          </TableCell>
                          <TableCell>
                            {user.avg_difficulty !== null ? (
                              <Badge variant={
                                user.avg_difficulty >= 4 ? "destructive" : 
                                user.avg_difficulty >= 3 ? "default" : 
                                "secondary"
                              }>
                                {user.avg_difficulty.toFixed(1)}/5
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground text-sm">N/A</span>
                            )}
                          </TableCell>
                          <TableCell>
                            {user.avg_quality !== null ? (
                              <Badge variant={
                                user.avg_quality >= 4 ? "default" : 
                                user.avg_quality >= 3 ? "secondary" : 
                                "outline"
                              }>
                                {user.avg_quality.toFixed(1)}/5
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground text-sm">N/A</span>
                            )}
                          </TableCell>
                          <TableCell>
                            {user.avg_confidence !== null ? (
                              <Badge variant={
                                user.avg_confidence >= 4 ? "default" : 
                                user.avg_confidence >= 3 ? "secondary" : 
                                "outline"
                              }>
                                {user.avg_confidence.toFixed(1)}/5
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground text-sm">N/A</span>
                            )}
                          </TableCell>
                          <TableCell>
                            {user.contribution_dialog_seen_at ? (
                              <Badge variant="default" className="bg-green-500/10 text-green-600 border-green-500/20">
                                <Check className="h-3 w-3 mr-1" />
                                Yes
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-muted-foreground">
                                <X className="h-3 w-3 mr-1" />
                                No
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell>
                            {user.last_activity ? new Date(user.last_activity).toLocaleDateString() : 'N/A'}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Latest Activity Tab */}
          <TabsContent value="latest-activity">
            <Card>
              <CardHeader>
                <CardTitle>Latest Activity</CardTitle>
                <CardDescription>Most recent question attempts from all users</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-4 mb-4 items-end">
                  <div className="flex gap-2">
                    <Button
                      variant={activityFilter === 'all' ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => setActivityFilter('all')}
                    >
                      All
                    </Button>
                    <Button
                      variant={activityFilter === 'has-feedback' ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => setActivityFilter('has-feedback')}
                    >
                      Has Feedback
                    </Button>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="text-sm text-muted-foreground whitespace-nowrap">Min words:</label>
                    <Input
                      type="number"
                      min={0}
                      value={minWordCount}
                      onChange={(e) => setMinWordCount(Number(e.target.value) || 0)}
                      className="w-20 h-8"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="text-sm text-muted-foreground whitespace-nowrap">Show:</label>
                    <Input
                      type="number"
                      min={1}
                      value={displayLimit}
                      onChange={(e) => setDisplayLimit(Number(e.target.value) || 20)}
                      className="w-20 h-8"
                    />
                  </div>
                  <Button
                    size="sm"
                    onClick={() => loadLatestAttempts(displayLimit, activityFilter === 'has-feedback', minWordCount)}
                    disabled={loadingMoreActivity}
                  >
                    {loadingMoreActivity ? 'Loading...' : 'Load'}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={downloadAttemptsAsCsv}
                    disabled={latestAttempts.length === 0}
                  >
                    <Download className="h-4 w-4 mr-1" />
                    CSV
                  </Button>
                </div>

                <p className="text-sm text-muted-foreground mb-4">Showing {latestAttempts.length} attempts</p>

                {latestAttempts.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    No attempts found
                  </div>
                ) : (
                  <div className="space-y-3">
                    {latestAttempts.map((attempt: any) => (
                      <Accordion type="single" collapsible key={attempt.id}>
                        <AccordionItem value={attempt.id}>
                          <Card>
                            <CardContent className="pt-6 pb-0">
                              <AccordionTrigger className="hover:no-underline">
                                <div className="space-y-2 w-full text-left">
                                  <div className="flex items-start justify-between w-full pr-4">
                                    <div className="flex-1">
                                      <h4 className="font-medium">{attempt.questions?.title || 'Unknown Question'}</h4>
                                      <p className="text-sm text-muted-foreground">
                                        {attempt.questions?.topics?.name || 'Unknown Topic'}
                                      </p>
                                      <p className="text-sm text-muted-foreground">
                                        {attempt.profiles?.name || 'Unknown User'} ({attempt.profiles?.email || 'N/A'})
                                      </p>
                                    </div>
                                    <div className="flex flex-col gap-2">
                                      <div className="flex items-center gap-2">
                                        {attempt.ai_feedback && (
                                          <Badge variant="default" className="text-xs">
                                            Has AI Feedback
                                          </Badge>
                                        )}
                                        {attempt.transcript && (
                                          <Badge variant="secondary" className="text-xs">
                                            Has Transcript
                                          </Badge>
                                        )}
                                        {attempt.duration_seconds && (
                                          <Badge variant="outline">
                                            {Math.floor(attempt.duration_seconds / 60)}m {attempt.duration_seconds % 60}s
                                          </Badge>
                                        )}
                                      </div>
                                      {attempt.ratings && (
                                        <div className="flex flex-col gap-2">
                                          {attempt.ratings.difficulty !== null && (
                                            <div className="flex items-center gap-2">
                                              <span className="text-xs font-medium text-muted-foreground min-w-[60px]">Difficulty:</span>
                                              <StarRating rating={attempt.ratings.difficulty} readonly size="sm" />
                                            </div>
                                          )}
                                          {attempt.ratings.question_quality !== null && (
                                            <div className="flex items-center gap-2">
                                              <span className="text-xs font-medium text-muted-foreground min-w-[60px]">Quality:</span>
                                              <StarRating rating={attempt.ratings.question_quality} readonly size="sm" />
                                            </div>
                                          )}
                                          {attempt.ratings.confidence !== null && (
                                            <div className="flex items-center gap-2">
                                              <span className="text-xs font-medium text-muted-foreground min-w-[60px]">Confidence:</span>
                                              <StarRating rating={attempt.ratings.confidence} readonly size="sm" />
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  
                                  <div className="flex items-center gap-4 text-sm text-muted-foreground">
                                    <span>
                                      {new Date(attempt.started_at).toLocaleString()}
                                    </span>
                                  </div>
                                </div>
                              </AccordionTrigger>
                              <AccordionContent>
                                <div className="space-y-4">
                                  {/* AI-Generated Feedback Section */}
                                  {attempt.ai_feedback && (
                                    <div className="pt-4 pb-4 border-t mt-2">
                                      <h5 className="font-medium text-sm mb-3">AI-Generated Feedback:</h5>
                                      <div className="text-sm bg-primary/5 p-4 rounded-md border border-primary/20">
                                        <p className="whitespace-pre-wrap">{attempt.ai_feedback}</p>
                                      </div>
                                    </div>
                                  )}
                                  
                                  {/* Written Feedback Section */}
                                  {attempt.ratings && (
                                    attempt.ratings.improvement_feedback || 
                                    attempt.ratings.experience_text || 
                                    attempt.ratings.ai_feedback_comments
                                  ) && (
                                    <div className="pt-4 pb-4 border-t mt-2">
                                      <h5 className="font-medium text-sm mb-3">Student Written Feedback:</h5>
                                      <div className="space-y-3">
                                        {attempt.ratings.experience_text && (
                                          <div>
                                            <p className="text-xs font-medium text-muted-foreground mb-1">Experience:</p>
                                            <p className="text-sm bg-muted/50 p-3 rounded-md">
                                              {attempt.ratings.experience_text}
                                            </p>
                                          </div>
                                        )}
                                        {attempt.ratings.improvement_feedback && (
                                          <div>
                                            <p className="text-xs font-medium text-muted-foreground mb-1">Improvement Suggestions:</p>
                                            <p className="text-sm bg-muted/50 p-3 rounded-md">
                                              {attempt.ratings.improvement_feedback}
                                            </p>
                                          </div>
                                        )}
                                        {attempt.ratings.ai_feedback_comments && (
                                          <div>
                                            <p className="text-xs font-medium text-muted-foreground mb-1">AI Feedback Comments:</p>
                                            <p className="text-sm bg-muted/50 p-3 rounded-md">
                                              {attempt.ratings.ai_feedback_comments}
                                            </p>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  )}
                                  
                                  {/* Transcript Section */}
                                  {attempt.transcript ? (
                                    <div className="pt-4 pb-4 border-t mt-2">
                                      <h5 className="font-medium text-sm mb-3">Conversation Transcript:</h5>
                                      <div className="space-y-3 max-h-[400px] overflow-y-auto pr-2">
                                        {(() => {
                                          try {
                                            const messages = JSON.parse(attempt.transcript);
                                            return messages.map((msg: any, idx: number) => (
                                              <div 
                                                key={idx}
                                                className={`p-3 rounded-lg ${
                                                  msg.role === 'user' 
                                                    ? 'bg-primary/10 ml-8' 
                                                    : 'bg-muted/50 mr-8'
                                                }`}
                                              >
                                                <div className="flex items-center gap-2 mb-1">
                                                  <Badge 
                                                    variant={msg.role === 'user' ? 'default' : 'secondary'}
                                                    className="text-xs"
                                                  >
                                                    {msg.role === 'user' ? 'Student' : 'AI Tutor'}
                                                  </Badge>
                                                </div>
                                                <p className="text-sm whitespace-pre-wrap">
                                                  {msg.text}
                                                </p>
                                              </div>
                                            ));
                                          } catch (e) {
                                            return (
                                              <div className="text-sm whitespace-pre-wrap bg-muted/50 p-3 rounded-md font-mono text-xs">
                                                {attempt.transcript}
                                              </div>
                                            );
                                          }
                                        })()}
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="pt-4 pb-4 border-t mt-2">
                                      <p className="text-sm text-muted-foreground italic">
                                        No transcript saved - session may not have been completed or transcript recording was not enabled
                                      </p>
                                    </div>
                                  )}
                                </div>
                              </AccordionContent>
                            </CardContent>
                          </Card>
                        </AccordionItem>
                      </Accordion>
                    ))
                  }
                  </div>
                )}

                {latestAttempts.length >= activityLimit && (
                  <div className="mt-6 text-center">
                    <Button
                      variant="outline"
                      onClick={handleLoadMoreActivity}
                      disabled={loadingMoreActivity}
                    >
                      {loadingMoreActivity ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Loading...
                        </>
                      ) : (
                        `Load More (showing ${activityLimit})`
                      )}
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Student Feedback Tab */}
          <TabsContent value="student-feedback">
            <Card>
              <CardHeader>
                <CardTitle>Student Feedback</CardTitle>
                <CardDescription>View all written feedback from students across all questions</CardDescription>
              </CardHeader>
              <CardContent>
                {/* Filter buttons */}
                <div className="flex gap-2 mb-6 flex-wrap">
                  <Button
                    variant={feedbackFilter === 'all' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setFeedbackFilter('all')}
                  >
                    All ({studentFeedback.length})
                  </Button>
                  <Button
                    variant={feedbackFilter === 'unmarked' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setFeedbackFilter('unmarked')}
                  >
                    Unmarked ({studentFeedback.filter(f => !f.admin_priority && !f.admin_completed).length})
                  </Button>
                  <Button
                    variant={feedbackFilter === 'priority' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setFeedbackFilter('priority')}
                  >
                    Priority ({studentFeedback.filter(f => f.admin_priority).length})
                  </Button>
                  <Button
                    variant={feedbackFilter === 'completed' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setFeedbackFilter('completed')}
                  >
                    Completed ({studentFeedback.filter(f => f.admin_completed).length})
                  </Button>
                </div>

                {studentFeedback.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    No student feedback available yet
                  </div>
                ) : (
                  <div className="space-y-4">
                    {studentFeedback
                      .filter((feedback: any) => {
                        if (feedbackFilter === 'all') return true;
                        if (feedbackFilter === 'unmarked') return !feedback.admin_priority && !feedback.admin_completed;
                        if (feedbackFilter === 'priority') return feedback.admin_priority;
                        if (feedbackFilter === 'completed') return feedback.admin_completed;
                        return true;
                      })
                      .map((feedback: any) => (
                      <Card key={feedback.id} className={`border-2 ${feedback.admin_priority ? 'border-orange-500' : ''} ${feedback.admin_completed ? 'opacity-60' : ''}`}>
                        <CardHeader>
                          <div className="flex items-start justify-between gap-4">
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-1">
                                <CardTitle className="text-base">
                                  {feedback.attempts?.questions?.title || 'Unknown Question'}
                                </CardTitle>
                                {feedback.admin_priority && (
                                  <Badge variant="destructive" className="text-xs">
                                    Priority
                                  </Badge>
                                )}
                                {feedback.admin_completed && (
                                  <Badge variant="secondary" className="text-xs">
                                    ✓ Completed
                                  </Badge>
                                )}
                              </div>
                              <CardDescription className="mt-1">
                                <div className="flex flex-wrap gap-2 items-center">
                                  <span>{feedback.attempts?.profiles?.name || 'Anonymous'}</span>
                                  <span>•</span>
                                  <span>{feedback.attempts?.profiles?.email || 'N/A'}</span>
                                  <span>•</span>
                                  <span>{new Date(feedback.created_at).toLocaleDateString()}</span>
                                  {feedback.attempts?.questions?.topics?.name && (
                                    <>
                                      <span>•</span>
                                      <Badge variant="outline" className="text-xs">
                                        {feedback.attempts?.questions?.topics?.name}
                                      </Badge>
                                    </>
                                  )}
                                </div>
                              </CardDescription>
                            </div>
                            <div className="flex flex-col gap-2">
                              <div className="flex gap-2">
                                {feedback.difficulty && (
                                  <Badge variant="secondary" className="text-xs">
                                    Difficulty: {feedback.difficulty}/5
                                  </Badge>
                                )}
                                {feedback.question_quality && (
                                  <Badge variant="secondary" className="text-xs">
                                    Quality: {feedback.question_quality}/5
                                  </Badge>
                                )}
                                {feedback.confidence && (
                                  <Badge variant="secondary" className="text-xs">
                                    Confidence: {feedback.confidence}/5
                                  </Badge>
                                )}
                              </div>
                              <div className="flex gap-2">
                                <Button
                                  size="sm"
                                  variant={feedback.admin_priority ? "destructive" : "outline"}
                                  onClick={() => handleToggleFeedbackPriority(feedback.id, feedback.admin_priority)}
                                >
                                  {feedback.admin_priority ? "Remove Priority" : "Mark Priority"}
                                </Button>
                                <Button
                                  size="sm"
                                  variant={feedback.admin_completed ? "secondary" : "outline"}
                                  onClick={() => handleToggleFeedbackCompleted(feedback.id, feedback.admin_completed)}
                                >
                                  {feedback.admin_completed ? "Mark Incomplete" : "Mark Complete"}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={async () => {
                                    try {
                                      // First fetch the question to check if it's part of a multipart
                                      const { data: question } = await supabase
                                        .from("questions")
                                        .select("id, parent_question_id")
                                        .eq("id", feedback.attempts.question_id)
                                        .single();
                                      
                                      if (!question) {
                                        toast.error("Question not found");
                                        return;
                                      }

                                      // If it's a part of a multipart question, navigate to edit the parent
                                      const questionIdToEdit = question.parent_question_id || question.id;
                                      navigate(`/creator?editQuestion=${questionIdToEdit}`);
                                    } catch (error) {
                                      console.error("Error navigating to edit:", error);
                                      toast.error("Failed to navigate to edit page");
                                    }
                                  }}
                                >
                                  <Edit className="h-4 w-4 mr-1" />
                                  Edit Question
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setStudentReplyDialog({ open: true, feedbackId: feedback.id });
                                    setReplyText("");
                                  }}
                                >
                                  <MessageSquare className="h-4 w-4 mr-1" />
                                  Reply
                                </Button>
                              </div>
                            </div>
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-3">
                          {feedback.experience_text && (
                            <div>
                              <h5 className="font-medium text-sm mb-1">Experience:</h5>
                              <p className="text-sm bg-muted/50 p-3 rounded-md">{feedback.experience_text}</p>
                            </div>
                          )}
                          {feedback.improvement_feedback && (
                            <div>
                              <h5 className="font-medium text-sm mb-1">Improvement Suggestions:</h5>
                              <p className="text-sm bg-muted/50 p-3 rounded-md">{feedback.improvement_feedback}</p>
                            </div>
                          )}
                          {feedback.ai_feedback_comments && (
                            <div>
                              <h5 className="font-medium text-sm mb-1">AI Feedback Comments:</h5>
                              <p className="text-sm bg-muted/50 p-3 rounded-md">{feedback.ai_feedback_comments}</p>
                            </div>
                          )}

                          {/* Show existing replies */}
                          {studentFeedbackReplies[feedback.id] && studentFeedbackReplies[feedback.id].length > 0 && (
                            <div className="space-y-2 mt-4 pt-4 border-t">
                              <p className="text-sm font-semibold">Replies:</p>
                              {studentFeedbackReplies[feedback.id]
                                .filter((reply: any) => !reply.parent_reply_id)
                                .map((reply: any) => {
                                  const renderReply = (r: any, depth: number = 0) => (
                                    <div key={r.id} style={{ marginLeft: `${depth * 16}px` }}>
                                      <div className="bg-muted p-3 rounded-lg space-y-1 mb-2">
                                        <div className="flex items-center gap-2">
                                          <span className="text-sm font-semibold">{r.profiles.name}</span>
                                          <Badge variant="outline" className="text-xs">{r.profiles.role}</Badge>
                                          <span className="text-xs text-muted-foreground">
                                            {formatDistanceToNow(new Date(r.created_at), { addSuffix: true })}
                                          </span>
                                        </div>
                                        <p className="text-sm">{r.reply_text}</p>
                                      </div>
                                      {/* Render nested replies */}
                                      {studentFeedbackReplies[feedback.id]
                                        .filter((nested: any) => nested.parent_reply_id === r.id)
                                        .map((nested: any) => renderReply(nested, depth + 1))}
                                    </div>
                                  );
                                  return renderReply(reply, 0);
                                })}
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    ))}
                    {studentFeedback.filter((feedback: any) => {
                      if (feedbackFilter === 'all') return true;
                      if (feedbackFilter === 'unmarked') return !feedback.admin_priority && !feedback.admin_completed;
                      if (feedbackFilter === 'priority') return feedback.admin_priority;
                      if (feedbackFilter === 'completed') return feedback.admin_completed;
                      return true;
                    }).length === 0 && (
                      <div className="text-center py-8 text-muted-foreground">
                        No feedback matches the selected filter
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>


          {/* Reports Tab */}
          <TabsContent value="reports">
            <Card>
              <CardHeader>
                <CardTitle>Question Issue Reports</CardTitle>
                <CardDescription>Review and manage issues reported by users</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {reports.map((report) => (
                    <Card key={report.id} className="border-2">
                      <CardHeader>
                        <div className="flex items-start justify-between">
                          <div className="space-y-1 flex-1">
                            <div className="flex items-center gap-2">
                              <Flag className="h-4 w-4 text-muted-foreground" />
                              <CardTitle className="text-lg">
                                {report.questions?.title || "Unknown Question"}
                              </CardTitle>
                            </div>
                            <div className="flex items-center gap-3 text-sm text-muted-foreground">
                              <span>
                                Reported by: {report.profiles?.name || "Anonymous"} 
                                {report.profiles?.email && ` (${report.profiles.email})`}
                              </span>
                              <span>•</span>
                              <span>{new Date(report.created_at).toLocaleDateString()}</span>
                            </div>
                          </div>
                          <Badge
                            variant={
                              report.status === "resolved"
                                ? "default"
                                : report.status === "in_progress"
                                ? "secondary"
                                : "destructive"
                            }
                          >
                            {report.status}
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <div>
                          <h4 className="font-semibold mb-2 flex items-center gap-2">
                            <AlertCircle className="h-4 w-4" />
                            Issue Description:
                          </h4>
                          <Card className="bg-muted/50">
                            <CardContent className="pt-4">
                              <p className="text-sm whitespace-pre-wrap">{report.issue_description}</p>
                            </CardContent>
                          </Card>
                        </div>

                        <div>
                          <h4 className="font-semibold mb-2">Admin Notes:</h4>
                          <Textarea
                            value={report.admin_notes || ''}
                            onChange={(e) => {
                              const updatedReports = reports.map(r =>
                                r.id === report.id ? { ...r, admin_notes: e.target.value } : r
                              );
                              setReports(updatedReports);
                            }}
                            placeholder="Add notes about this issue..."
                            rows={3}
                          />
                          <Button
                            size="sm"
                            className="mt-2"
                            onClick={() => handleUpdateReportNotes(report.id, report.admin_notes || '')}
                          >
                            Save Notes
                          </Button>
                        </div>

                        <div className="flex items-center gap-2">
                          <label className="text-sm font-medium">Status:</label>
                          <Select
                            value={report.status}
                            onValueChange={(value) => handleUpdateReportStatus(report.id, value)}
                          >
                            <SelectTrigger className="w-40">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="open">Open</SelectItem>
                              <SelectItem value="in_progress">In Progress</SelectItem>
                              <SelectItem value="resolved">Resolved</SelectItem>
                            </SelectContent>
                          </Select>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              const topicId = report.questions?.topic_id;
                              if (topicId) {
                                navigate(`/practice/${topicId}?question=${report.question_id}`);
                              } else {
                                toast.error("Cannot navigate to question - missing topic information");
                              }
                            }}
                          >
                            View Question
                          </Button>
                        </div>

                        {report.resolved_at && (
                          <p className="text-sm text-muted-foreground">
                            Resolved on: {new Date(report.resolved_at).toLocaleDateString()}
                          </p>
                        )}
                      </CardContent>
                    </Card>
                  ))}
                  {reports.length === 0 && (
                    <p className="text-center text-muted-foreground py-8">No reports yet</p>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Questions Tab */}
          <TabsContent value="questions">
            <Card>
              <CardHeader>
                <div className="flex justify-between items-start">
                  <div>
                    <CardTitle>Question Management</CardTitle>
                    <CardDescription>View and edit all approved questions</CardDescription>
                  </div>
                  <Button
                    variant="outline"
                    onClick={async () => {
                      const filteredQuestions = questions.filter(q => {
                        if (questionSubjectFilter !== 'all' && (q.topics as any)?.subject_id !== questionSubjectFilter) {
                          return false;
                        }
                        if (questionTopicFilter !== 'all' && q.topic_id !== questionTopicFilter) {
                          return false;
                        }
                        return true;
                      }).filter(q => !q.parent_question_id);

                      let withAnswers;
                      try {
                        withAnswers = await withQuestionSecrets(filteredQuestions as any[]);
                      } catch (e) {
                        console.error("Export: could not load answers", e);
                        toast.error("Could not load the answers for the export");
                        return;
                      }
                      const exportData = withAnswers.map((q: any) => ({
                        title: q.title,
                        topic: q.topics?.name,
                        subject: ((q.topics as any)?.subjects as any)?.name,
                        question_text: q.question_text,
                        model_answer: q.model_answer,
                        hints: q.hints,
                        difficulty: q.difficulty_hint,
                        has_extract: q.has_extract,
                        extract_content: q.extract_content,
                        extract_time_minutes: q.extract_time_minutes,
                        question_format: q.question_format,
                        answer_format: q.answer_format,
                        parts_count: q.parts_count || 0,
                        notes_to_gpt: q.notes_to_gpt
                      }));

                      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      const filterDesc = questionTopicFilter !== 'all' 
                        ? topics.find(t => t.id === questionTopicFilter)?.name || 'filtered'
                        : 'all';
                      a.download = `questions-${filterDesc.toLowerCase().replace(/\s+/g, '-')}-${new Date().toISOString().split('T')[0]}.json`;
                      document.body.appendChild(a);
                      a.click();
                      document.body.removeChild(a);
                      URL.revokeObjectURL(url);
                      toast.success(`Exported ${exportData.length} questions`);
                    }}
                  >
                    Export Questions
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Filters */}
                <div className="flex items-center gap-4 flex-wrap">
                  <div className="flex items-center gap-2">
                    <label className="text-sm font-medium whitespace-nowrap">Topic:</label>
                    <Select value={questionTopicFilter} onValueChange={setQuestionTopicFilter}>
                      <SelectTrigger className="w-[200px] bg-background">
                        <SelectValue placeholder="All topics" />
                      </SelectTrigger>
                      <SelectContent className="bg-background border border-border z-50">
                        <SelectItem value="all">All Topics</SelectItem>
                        {topics.map((topic) => (
                          <SelectItem key={topic.id} value={topic.id}>
                            {topic.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Title</TableHead>
                      <TableHead>Topic</TableHead>
                      <TableHead>Subject</TableHead>
                      <TableHead>Parts</TableHead>
                      <TableHead>Avg Time</TableHead>
                      <TableHead>Difficulty</TableHead>
                      <TableHead>Format</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {questions
                      .filter(q => {
                        // Filter by subject
                        if (questionSubjectFilter !== 'all' && (q.topics as any)?.subject_id !== questionSubjectFilter) {
                          return false;
                        }
                        // Filter by topic
                        if (questionTopicFilter !== 'all' && q.topic_id !== questionTopicFilter) {
                          return false;
                        }
                        return true;
                      })
                      .filter(q => !q.parent_question_id) // Only show parent questions, not individual parts
                      .sort((a, b) => {
                        const aSubject = ((a.topics as any)?.subjects as any)?.name || '';
                        const bSubject = ((b.topics as any)?.subjects as any)?.name || '';
                        return aSubject.localeCompare(bSubject);
                      })
                      .map((question) => (
                      <TableRow key={question.id}>
                        <TableCell className="font-medium max-w-md truncate">
                          {question.title}
                        </TableCell>
                        <TableCell>{question.topics?.name}</TableCell>
                        <TableCell>{((question.topics as any)?.subjects as any)?.name || 'N/A'}</TableCell>
                        <TableCell>
                          {question.parts_count ? (
                            <Badge variant="secondary">{question.parts_count} parts</Badge>
                          ) : (
                            <span className="text-muted-foreground">Single</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {question.avg_time ? (
                            <span className="text-sm">
                              {Math.floor(question.avg_time / 60)}m {question.avg_time % 60}s
                            </span>
                          ) : (
                            <span className="text-muted-foreground text-sm">No data</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{question.difficulty_hint}/5</Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant={question.question_format === "latex" ? "default" : "secondary"}>
                            {question.question_format}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant={question.status === "approved" ? "default" : "secondary"}>
                            {question.status}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              asChild
                              className="flex items-center gap-1"
                            >
                              <Link to={`/creator?editQuestion=${question.id}`}>
                                <Edit className="h-3 w-3" />
                                Edit
                              </Link>
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => setDeletingQuestionId(question.id)}
                              className="flex items-center gap-1"
                            >
                              <Trash2 className="h-3 w-3" />
                              Delete
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {questions.length === 0 && (
                  <p className="text-center text-muted-foreground py-8">No questions yet</p>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Topics Tab */}
          <TabsContent value="topics">
            <Card>
              <CardHeader>
                <CardTitle>Topic Management</CardTitle>
                <CardDescription>Enable or disable topics</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Course Filter */}
                <div className="flex items-center gap-4">
                  <label className="text-sm font-medium">Filter by Course:</label>
                  <Select value={topicCourseFilter} onValueChange={setTopicCourseFilter}>
                    <SelectTrigger className="w-[200px] bg-background">
                      <SelectValue placeholder="All courses" />
                    </SelectTrigger>
                    <SelectContent className="bg-background border border-border z-50">
                      <SelectItem value="all">All Courses</SelectItem>
                      {courses.map((course) => (
                        <SelectItem key={course.id} value={course.id}>
                          {course.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Course</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {topics
                      .filter(t => 
                        topicCourseFilter === 'all' || 
                        t.course_id === topicCourseFilter
                      )
                      .sort((a, b) => {
                        const aCourse = (a as any).courses?.title || '';
                        const bCourse = (b as any).courses?.title || '';
                        return aCourse.localeCompare(bCourse);
                      })
                      .map((topic) => (
                      <TableRow key={topic.id}>
                        <TableCell className="font-medium">{topic.name}</TableCell>
                        <TableCell>{(topic as any).courses?.title || 'No course'}</TableCell>
                        <TableCell>
                          <Badge variant={topic.is_active ? "default" : "secondary"}>
                            {topic.is_active ? "Active" : "Inactive"}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleToggleTopic(topic.id, topic.is_active)}
                          >
                            {topic.is_active ? "Deactivate" : "Activate"}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Tutor Prompts Tab */}
          <TabsContent value="prompts">
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>System Prompt</CardTitle>
                  <CardDescription>Universal prompt applied to all subjects and topics during tutoring</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Textarea 
                    value={systemPrompt}
                    onChange={(e) => setSystemPrompt(e.target.value)}
                    rows={8}
                    className="font-mono text-sm"
                  />
                  <Button onClick={() => handleUpdateSystemPrompt()}>
                    Save System Prompt
                  </Button>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Course Prompts</CardTitle>
                  <CardDescription>Prompts specific to each course during tutoring</CardDescription>
                </CardHeader>
                <CardContent>
                  {/* Filter */}
                  <div className="flex items-center gap-2 mb-4">
                    <label className="text-sm font-medium whitespace-nowrap">Filter by Course:</label>
                    <Select value={promptCourseFilter} onValueChange={setPromptCourseFilter}>
                      <SelectTrigger className="w-[200px] bg-background">
                        <SelectValue placeholder="All courses" />
                      </SelectTrigger>
                      <SelectContent className="bg-background border border-border z-50">
                        <SelectItem value="all">All Courses</SelectItem>
                        {courses.map((course) => (
                          <SelectItem key={course.id} value={course.id}>
                            {course.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Course</TableHead>
                        <TableHead>Prompt</TableHead>
                        <TableHead>Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {courses
                        .filter(c => promptCourseFilter === 'all' || c.id === promptCourseFilter)
                        .map((course) => (
                        <TableRow key={course.id}>
                          <TableCell className="font-medium">{course.title}</TableCell>
                          <TableCell>
                            <Textarea 
                              value={course.subject_prompt || ''}
                              onChange={(e) => {
                                setCourses(courses.map(c => 
                                  c.id === course.id 
                                    ? { ...c, subject_prompt: e.target.value }
                                    : c
                                ));
                              }}
                              rows={3}
                              className="font-mono text-xs"
                            />
                          </TableCell>
                          <TableCell>
                            <Button
                              size="sm"
                              onClick={() => handleUpdateCoursePrompt(course.id, course.subject_prompt)}
                            >
                              Save
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Topic Prompts</CardTitle>
                  <CardDescription>Prompts specific to each topic during tutoring</CardDescription>
                </CardHeader>
                <CardContent>
                  {/* Filter */}
                  <div className="flex items-center gap-2 mb-4">
                    <label className="text-sm font-medium whitespace-nowrap">Filter by Course:</label>
                    <Select value={promptTopicCourseFilter} onValueChange={setPromptTopicCourseFilter}>
                      <SelectTrigger className="w-[200px] bg-background">
                        <SelectValue placeholder="All courses" />
                      </SelectTrigger>
                      <SelectContent className="bg-background border border-border z-50">
                        <SelectItem value="all">All Courses</SelectItem>
                        {courses.map((course) => (
                          <SelectItem key={course.id} value={course.id}>
                            {course.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Topic</TableHead>
                        <TableHead>Course</TableHead>
                        <TableHead>Prompt</TableHead>
                        <TableHead>Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {topics
                        .filter(t => promptTopicCourseFilter === 'all' || t.course_id === promptTopicCourseFilter)
                        .map((topic) => (
                        <TableRow key={topic.id}>
                          <TableCell className="font-medium">{topic.name}</TableCell>
                          <TableCell>{topic.courses?.title || 'No course'}</TableCell>
                          <TableCell>
                            <Textarea 
                              value={(topic as any).topic_prompt || ''}
                              onChange={(e) => {
                                setTopics(topics.map(t => 
                                  t.id === topic.id 
                                    ? { ...t, topic_prompt: e.target.value } as any
                                    : t
                                ));
                              }}
                              rows={3}
                              className="font-mono text-xs"
                            />
                          </TableCell>
                          <TableCell>
                            <Button
                              size="sm"
                              onClick={() => handleUpdateTopicPrompt(topic.id, (topic as any).topic_prompt)}
                            >
                              Save Prompt
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* Feedback Prompts Tab */}
          <TabsContent value="feedback-prompts">
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>System Feedback Prompt</CardTitle>
                  <CardDescription>Universal prompt applied when generating feedback for all subjects and topics</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Textarea 
                    value={feedbackPrompt}
                    onChange={(e) => setFeedbackPrompt(e.target.value)}
                    rows={8}
                    className="font-mono text-sm"
                    placeholder='You are a tutor giving constructive feedback...'
                  />
                  <Button onClick={() => handleUpdateFeedbackPrompt()}>
                    Save System Feedback Prompt
                  </Button>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Course Feedback Prompts</CardTitle>
                  <CardDescription>Feedback prompts specific to each course</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center gap-2 mb-4">
                    <label className="text-sm font-medium whitespace-nowrap">Filter by Course:</label>
                    <Select value={feedbackPromptCourseFilter} onValueChange={setFeedbackPromptCourseFilter}>
                      <SelectTrigger className="w-[200px] bg-background">
                        <SelectValue placeholder="All courses" />
                      </SelectTrigger>
                      <SelectContent className="bg-background border border-border z-50">
                        <SelectItem value="all">All Courses</SelectItem>
                        {courses.map((course) => (
                          <SelectItem key={course.id} value={course.id}>{course.title}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Course</TableHead>
                        <TableHead>Feedback Prompt</TableHead>
                        <TableHead>Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {courses
                        .filter(c => feedbackPromptCourseFilter === 'all' || c.id === feedbackPromptCourseFilter)
                        .map((course) => (
                        <TableRow key={course.id}>
                          <TableCell className="font-medium">{course.title}</TableCell>
                          <TableCell>
                            <Textarea 
                              value={course.feedback_subject_prompt || ''}
                              onChange={(e) => {
                                setCourses(courses.map(c => 
                                  c.id === course.id ? { ...c, feedback_subject_prompt: e.target.value } : c
                                ));
                              }}
                              rows={3}
                              className="font-mono text-xs"
                              placeholder="Course-specific feedback guidance..."
                            />
                          </TableCell>
                          <TableCell>
                            <Button size="sm" onClick={() => handleUpdateCourseFeedbackPrompt(course.id, course.feedback_subject_prompt)}>Save</Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Topic Feedback Prompts</CardTitle>
                  <CardDescription>Feedback prompts specific to each topic</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center gap-2 mb-4">
                    <label className="text-sm font-medium whitespace-nowrap">Filter by Course:</label>
                    <Select value={feedbackPromptTopicCourseFilter} onValueChange={setFeedbackPromptTopicCourseFilter}>
                      <SelectTrigger className="w-[200px] bg-background">
                        <SelectValue placeholder="All courses" />
                      </SelectTrigger>
                      <SelectContent className="bg-background border border-border z-50">
                        <SelectItem value="all">All Courses</SelectItem>
                        {courses.map((course) => (
                          <SelectItem key={course.id} value={course.id}>{course.title}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Topic</TableHead>
                        <TableHead>Course</TableHead>
                        <TableHead>Feedback Prompt</TableHead>
                        <TableHead>Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {topics
                        .filter(t => feedbackPromptTopicCourseFilter === 'all' || t.course_id === feedbackPromptTopicCourseFilter)
                        .map((topic) => (
                        <TableRow key={topic.id}>
                          <TableCell className="font-medium">{topic.name}</TableCell>
                          <TableCell>{topic.courses?.title || 'No course'}</TableCell>
                          <TableCell>
                            <Textarea 
                              value={(topic as any).feedback_topic_prompt || ''}
                              onChange={(e) => {
                                setTopics(topics.map(t => 
                                  t.id === topic.id ? { ...t, feedback_topic_prompt: e.target.value } as any : t
                                ));
                              }}
                              rows={3}
                              className="font-mono text-xs"
                              placeholder="Topic-specific feedback guidance..."
                            />
                          </TableCell>
                          <TableCell>
                            <Button size="sm" onClick={() => handleUpdateTopicFeedbackPrompt(topic.id, (topic as any).feedback_topic_prompt)}>Save</Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* Termination Prompts Tab */}
          <TabsContent value="termination-prompts">
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>System Termination Prompt</CardTitle>
                  <CardDescription>Universal prompt for when the AI should end conversations when students reach the correct answer</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Textarea 
                    value={terminationPrompt}
                    onChange={(e) => setTerminationPrompt(e.target.value)}
                    rows={8}
                    className="font-mono text-sm"
                    placeholder="When the student reaches the correct answer, congratulate them and say exactly: You've got it! You can now move on to the next question."
                  />
                  <Button onClick={() => handleUpdateTerminationPrompt()}>
                    Save System Termination Prompt
                  </Button>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Course Termination Prompts</CardTitle>
                  <CardDescription>Termination prompts specific to each course</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center gap-2 mb-4">
                    <label className="text-sm font-medium whitespace-nowrap">Filter by Course:</label>
                    <Select value={terminationPromptCourseFilter} onValueChange={setTerminationPromptCourseFilter}>
                      <SelectTrigger className="w-[200px] bg-background">
                        <SelectValue placeholder="All courses" />
                      </SelectTrigger>
                      <SelectContent className="bg-background border border-border z-50">
                        <SelectItem value="all">All Courses</SelectItem>
                        {courses.map((course) => (
                          <SelectItem key={course.id} value={course.id}>{course.title}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Course</TableHead>
                        <TableHead>Termination Prompt</TableHead>
                        <TableHead>Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {courses
                        .filter(c => terminationPromptCourseFilter === 'all' || c.id === terminationPromptCourseFilter)
                        .map((course) => (
                        <TableRow key={course.id}>
                          <TableCell className="font-medium">{course.title}</TableCell>
                          <TableCell>
                            <Textarea 
                              value={course.termination_subject_prompt || ''}
                              onChange={(e) => {
                                setCourses(courses.map(c => 
                                  c.id === course.id ? { ...c, termination_subject_prompt: e.target.value } : c
                                ));
                              }}
                              rows={3}
                              className="font-mono text-xs"
                              placeholder="Course-specific termination guidance..."
                            />
                          </TableCell>
                          <TableCell>
                            <Button size="sm" onClick={() => handleUpdateCourseTerminationPrompt(course.id, course.termination_subject_prompt)}>Save</Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Topic Termination Prompts</CardTitle>
                  <CardDescription>Termination prompts specific to each topic</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center gap-2 mb-4">
                    <label className="text-sm font-medium whitespace-nowrap">Filter by Course:</label>
                    <Select value={terminationPromptTopicCourseFilter} onValueChange={setTerminationPromptTopicCourseFilter}>
                      <SelectTrigger className="w-[200px] bg-background">
                        <SelectValue placeholder="All courses" />
                      </SelectTrigger>
                      <SelectContent className="bg-background border border-border z-50">
                        <SelectItem value="all">All Courses</SelectItem>
                        {courses.map((course) => (
                          <SelectItem key={course.id} value={course.id}>{course.title}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Topic</TableHead>
                        <TableHead>Course</TableHead>
                        <TableHead>Termination Prompt</TableHead>
                        <TableHead>Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {topics
                        .filter(t => terminationPromptTopicCourseFilter === 'all' || t.course_id === terminationPromptTopicCourseFilter)
                        .map((topic) => (
                        <TableRow key={topic.id}>
                          <TableCell className="font-medium">{topic.name}</TableCell>
                          <TableCell>{topic.courses?.title || 'No course'}</TableCell>
                          <TableCell>
                            <Textarea 
                              value={(topic as any).termination_topic_prompt || ''}
                              onChange={(e) => {
                                setTopics(topics.map(t => 
                                  t.id === topic.id ? { ...t, termination_topic_prompt: e.target.value } as any : t
                                ));
                              }}
                              rows={3}
                              className="font-mono text-xs"
                              placeholder="Topic-specific termination guidance..."
                            />
                          </TableCell>
                          <TableCell>
                            <Button size="sm" onClick={() => handleUpdateTopicTerminationPrompt(topic.id, (topic as any).termination_topic_prompt)}>Save</Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* User Feedback Tab */}
          <TabsContent value="user-feedback">
            <Card>
              <CardHeader>
                <CardTitle>User Feedback & Feature Requests</CardTitle>
                <CardDescription>Manage user submissions for features and improvements</CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Type</TableHead>
                      <TableHead>Title</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead>Email</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {userFeedback.map((feedback) => (
                      <TableRow key={feedback.id}>
                        <TableCell>
                          <Badge variant="outline">
                            {feedback.feedback_type.replace('_', ' ')}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-medium max-w-xs truncate">
                          {feedback.title}
                        </TableCell>
                        <TableCell className="max-w-md truncate">
                          {feedback.description}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {feedback.user_email}
                        </TableCell>
                        <TableCell className="text-sm">
                          {new Date(feedback.created_at).toLocaleDateString()}
                        </TableCell>
                        <TableCell>
                          <Badge variant={
                            feedback.status === 'completed' ? 'default' :
                            feedback.status === 'in_progress' ? 'secondary' :
                            'outline'
                          }>
                            {feedback.status}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex gap-2">
                            <Select
                              value={feedback.status}
                              onValueChange={(status) => handleUpdateFeedbackStatus(feedback.id, status)}
                            >
                              <SelectTrigger className="w-[140px]">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="pending">Pending</SelectItem>
                                <SelectItem value="in_progress">In Progress</SelectItem>
                                <SelectItem value="completed">Completed</SelectItem>
                                <SelectItem value="declined">Declined</SelectItem>
                              </SelectContent>
                            </Select>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setUserFeedbackReplyDialog({ open: true, feedbackId: feedback.id });
                                setReplyText("");
                              }}
                            >
                              <MessageSquare className="h-4 w-4 mr-1" />
                              Reply
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {userFeedback.length === 0 && (
                  <p className="text-center text-muted-foreground py-8">No feedback submissions yet</p>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>


      {/* Student Feedback Reply Dialog */}
      <Dialog open={studentReplyDialog.open} onOpenChange={(open) => setStudentReplyDialog(prev => ({ open, feedbackId: open ? prev.feedbackId : null }))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reply to Student Feedback</DialogTitle>
            <DialogDescription>
              Your reply will be visible to the student who submitted this feedback.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="student-reply">Reply</Label>
              <Textarea
                id="student-reply"
                placeholder="Type your reply here..."
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                rows={5}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setStudentReplyDialog({ open: false, feedbackId: null })}
              disabled={submittingReply}
            >
              Cancel
            </Button>
            <Button onClick={handleSubmitStudentFeedbackReply} disabled={submittingReply}>
              {submittingReply ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Sending...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4 mr-2" />
                  Send Reply
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* User Feedback Reply Dialog */}
      <Dialog open={userFeedbackReplyDialog.open} onOpenChange={(open) => setUserFeedbackReplyDialog({ open, feedbackId: null })}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reply to User Feedback</DialogTitle>
            <DialogDescription>
              Your reply will be visible to the user who submitted this feedback.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="user-reply">Reply</Label>
              <Textarea
                id="user-reply"
                placeholder="Type your reply here..."
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                rows={5}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setUserFeedbackReplyDialog({ open: false, feedbackId: null })}
              disabled={submittingReply}
            >
              Cancel
            </Button>
            <Button onClick={handleSubmitUserFeedbackReply} disabled={submittingReply}>
              {submittingReply ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Sending...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4 mr-2" />
                  Send Reply
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* User Details Sheet */}
      <Sheet open={!!selectedUser} onOpenChange={(open) => !open && setSelectedUser(null)}>
        <SheetContent className="w-[600px] sm:w-[800px] sm:max-w-[90vw] overflow-y-auto">
          <SheetHeader>
            <SheetTitle>User Activity Details</SheetTitle>
            <SheetDescription>
              Full question log for {selectedUser?.user_name}
            </SheetDescription>
          </SheetHeader>
          
          <div className="mt-6 space-y-6">
            {/* Summary Stats */}
            <div className="grid grid-cols-2 gap-4">
              <Card>
                <CardContent className="pt-6">
                  <div className="text-2xl font-bold">{selectedUser?.total_attempts}</div>
                  <p className="text-xs text-muted-foreground">Total Attempts</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-6">
                  <div className="text-2xl font-bold">{selectedUser?.unique_questions}</div>
                  <p className="text-xs text-muted-foreground">Unique Questions</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-6">
                  <div className="text-2xl font-bold">
                    {selectedUser ? Math.floor(selectedUser.total_time_seconds / 60) : 0}m
                  </div>
                  <p className="text-xs text-muted-foreground">Total Time</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-6">
                  <div className="text-2xl font-bold">
                    {selectedUser?.avg_confidence !== null && selectedUser?.avg_confidence !== undefined
                      ? selectedUser.avg_confidence.toFixed(1) 
                      : 'N/A'}
                  </div>
                  <p className="text-xs text-muted-foreground">Avg Confidence</p>
                </CardContent>
              </Card>
            </div>

            {/* Question Log */}
            <div>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold">Question Log</h3>
                <Badge variant="outline" className="text-xs">
                  {userAttemptDetails.filter(a => a.transcript).length} with transcripts
                </Badge>
              </div>
              <div className="space-y-3">
                {userAttemptDetails.length === 0 ? (
                  <p className="text-center text-muted-foreground py-8">No attempts found</p>
                ) : (
                  userAttemptDetails.map((attempt) => (
                    <Accordion type="single" collapsible key={attempt.id}>
                      <AccordionItem value={attempt.id}>
                        <Card>
                          <CardContent className="pt-6 pb-0">
                            <AccordionTrigger className="hover:no-underline">
                              <div className="space-y-2 w-full text-left">
                                <div className="flex items-start justify-between w-full pr-4">
                                  <div className="flex-1">
                                    <h4 className="font-medium">{attempt.questions?.title || 'Unknown Question'}</h4>
                                    <p className="text-sm text-muted-foreground">
                                      {attempt.questions?.topics?.name || 'Unknown Topic'}
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    {attempt.transcript && (
                                      <Badge variant="secondary" className="text-xs">
                                        Has Transcript
                                      </Badge>
                                    )}
                                    {attempt.duration_seconds && (
                                      <Badge variant="outline">
                                        {Math.floor(attempt.duration_seconds / 60)}m {attempt.duration_seconds % 60}s
                                      </Badge>
                                    )}
                                  </div>
                                </div>
                                
                                <div className="flex items-center gap-4 text-sm">
                                  <span className="text-muted-foreground">
                                    {new Date(attempt.started_at).toLocaleString()}
                                  </span>
                                  
                                  {attempt.ratings && attempt.ratings.length > 0 && (
                                    <div className="flex items-center gap-2">
                                      {attempt.ratings[0].difficulty !== null && (
                                        <Badge variant="secondary" className="text-xs">
                                          Diff: {attempt.ratings[0].difficulty}/5
                                        </Badge>
                                      )}
                                      {attempt.ratings[0].question_quality !== null && (
                                        <Badge variant="secondary" className="text-xs">
                                          Quality: {attempt.ratings[0].question_quality}/5
                                        </Badge>
                                      )}
                                      {attempt.ratings[0].confidence !== null && (
                                        <Badge variant="secondary" className="text-xs">
                                          Conf: {attempt.ratings[0].confidence}/5
                                        </Badge>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </AccordionTrigger>
                            <AccordionContent>
                              <div className="space-y-4">
                                {/* Written Feedback Section */}
                                {attempt.ratings && attempt.ratings.length > 0 && (
                                  (attempt.ratings[0] as any).improvement_feedback || 
                                  (attempt.ratings[0] as any).experience_text || 
                                  (attempt.ratings[0] as any).ai_feedback_comments
                                ) && (
                                  <div className="pt-4 pb-4 border-t mt-2">
                                    <h5 className="font-medium text-sm mb-3">Student Written Feedback:</h5>
                                    <div className="space-y-3">
                                      {(attempt.ratings[0] as any).experience_text && (
                                        <div>
                                          <p className="text-xs font-medium text-muted-foreground mb-1">Experience:</p>
                                          <p className="text-sm bg-muted/50 p-3 rounded-md">
                                            {(attempt.ratings[0] as any).experience_text}
                                          </p>
                                        </div>
                                      )}
                                      {(attempt.ratings[0] as any).improvement_feedback && (
                                        <div>
                                          <p className="text-xs font-medium text-muted-foreground mb-1">Improvement Suggestions:</p>
                                          <p className="text-sm bg-muted/50 p-3 rounded-md">
                                            {(attempt.ratings[0] as any).improvement_feedback}
                                          </p>
                                        </div>
                                      )}
                                      {(attempt.ratings[0] as any).ai_feedback_comments && (
                                        <div>
                                          <p className="text-xs font-medium text-muted-foreground mb-1">AI Feedback Comments:</p>
                                          <p className="text-sm bg-muted/50 p-3 rounded-md">
                                            {(attempt.ratings[0] as any).ai_feedback_comments}
                                          </p>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                )}
                                
                                {/* Transcript Section */}
                                {attempt.transcript ? (
                                  <div className="pt-4 pb-4 border-t mt-2">
                                    <h5 className="font-medium text-sm mb-3">Conversation Transcript:</h5>
                                    <div className="space-y-3 max-h-[400px] overflow-y-auto pr-2">
                                      {(() => {
                                        try {
                                          const messages = JSON.parse(attempt.transcript);
                                          return messages.map((msg: any, idx: number) => (
                                            <div 
                                              key={idx}
                                              className={`p-3 rounded-lg ${
                                                msg.role === 'user' 
                                                  ? 'bg-primary/10 ml-8' 
                                                  : 'bg-muted/50 mr-8'
                                              }`}
                                            >
                                              <div className="flex items-center gap-2 mb-1">
                                                <Badge 
                                                  variant={msg.role === 'user' ? 'default' : 'secondary'}
                                                  className="text-xs"
                                                >
                                                  {msg.role === 'user' ? 'Student' : 'AI Tutor'}
                                                </Badge>
                                              </div>
                                              <p className="text-sm whitespace-pre-wrap">
                                                {msg.text}
                                              </p>
                                            </div>
                                          ));
                                        } catch (e) {
                                          return (
                                            <div className="text-sm whitespace-pre-wrap bg-muted/50 p-3 rounded-md font-mono text-xs">
                                              {attempt.transcript}
                                            </div>
                                          );
                                        }
                                      })()}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="pt-4 pb-4 border-t mt-2">
                                    <p className="text-sm text-muted-foreground italic">
                                      No transcript saved - session may not have been completed or transcript recording was not enabled
                                    </p>
                                  </div>
                                )}
                              </div>
                            </AccordionContent>
                          </CardContent>
                        </Card>
                      </AccordionItem>
                    </Accordion>
                  ))
                )}
              </div>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* Delete Question Confirmation Dialog */}
      <Dialog open={!!deletingQuestionId} onOpenChange={(open) => !open && setDeletingQuestionId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Question</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this question? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletingQuestionId(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (deletingQuestionId) {
                  handleDeleteQuestion(deletingQuestionId);
                }
              }}
            >
              Delete Question
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete User Confirmation Dialog */}
      <Dialog open={!!deletingUserId} onOpenChange={(open) => !open && setDeletingUserId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete User</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this user? This action cannot be undone and will remove all their data including attempts, ratings, and submissions.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletingUserId(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (deletingUserId) {
                  handleDeleteUser(deletingUserId);
                }
              }}
            >
              Delete User
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <UserCourseManagementDialog
        open={courseManagementDialog.open}
        onOpenChange={(open) => setCourseManagementDialog({ ...courseManagementDialog, open })}
        userId={courseManagementDialog.userId}
        userName={courseManagementDialog.userName}
        onUpdate={loadProfiles}
      />
    </div>
    </>
  );
};

export default Admin;
