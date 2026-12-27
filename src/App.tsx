import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Suspense, lazy } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Layout } from "@/components/Layout";
import { NavigationBlockerProvider } from "@/contexts/NavigationBlockerContext";
import { GlobalSessionChecker } from "@/components/GlobalSessionChecker";
import Index from "./pages/Index";
import Auth from "./pages/Auth";
import NotFound from "./pages/NotFound";
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Courses = lazy(() => import("./pages/Courses"));
import { CourseRoutes, LegacyRoute } from "./pages/CourseRoutes";
const CourseDocumentView = lazy(() => import("./pages/CourseDocumentView"));
const Practice = lazy(() => import("./pages/Practice"));
const TopicQuestions = lazy(() => import("./pages/TopicQuestions"));
const GuideView = lazy(() => import("./pages/GuideView"));
const Creator = lazy(() => import("./pages/Creator"));
const Admin = lazy(() => import("./pages/Admin"));
const Review = lazy(() => import("./pages/Review"));
const Feedback = lazy(() => import("./pages/Feedback"));
const QuestionFeedback = lazy(() => import("./pages/QuestionFeedback"));
const UserFeedback = lazy(() => import("./pages/UserFeedback"));
const CameraUploadPage = lazy(() => import("./pages/CameraUploadPage"));
const HomeworkView = lazy(() => import("./components/HomeworkView").then((m) => ({ default: m.HomeworkView })));
const HowItWorks = lazy(() => import("./pages/HowItWorks"));
const Demo = lazy(() => import("./pages/Demo"));
const Subscribe = lazy(() => import("./pages/Subscribe"));
const Privacy = lazy(() => import("./pages/Privacy"));

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <NavigationBlockerProvider>
          <GlobalSessionChecker />
          <Layout>
          <Suspense fallback={<div className="flex min-h-[50vh] items-center justify-center text-muted-foreground">Loading…</div>}>
          <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/how-it-works" element={<HowItWorks />} />
            <Route path="/demo" element={<Demo />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/auth" element={<Auth />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/courses" element={<Courses />} />
            {/* Readable URLs: /course/<course>/<topic>/<question> and so on (see src/lib/routeResolver.ts) */}
            <Route path="/course/:courseId/*" element={<CourseRoutes />} />
            {/* Old id URLs redirect to the readable ones */}
            <Route path="/course-doc/:courseId/:documentId" element={<LegacyRoute kind="doc"><CourseDocumentView /></LegacyRoute>} />
            <Route path="/practice/:topicId" element={<LegacyRoute kind="practice"><Practice /></LegacyRoute>} />
            <Route path="/topic/:topicId/questions" element={<LegacyRoute kind="topic"><TopicQuestions /></LegacyRoute>} />
            <Route path="/topic/:topicId" element={<LegacyRoute kind="topic"><TopicQuestions /></LegacyRoute>} />
            <Route path="/creator" element={<Creator />} />
            <Route path="/admin" element={<Admin />} />
            <Route path="/guide/:topicId/:documentId" element={<LegacyRoute kind="guide"><GuideView /></LegacyRoute>} />
            <Route path="/guide/:topicId" element={<LegacyRoute kind="guide"><GuideView /></LegacyRoute>} />
            <Route path="/review/:attemptId" element={<LegacyRoute kind="review"><Review /></LegacyRoute>} />
            <Route path="/feedback/:attemptId" element={<LegacyRoute kind="feedback"><Feedback /></LegacyRoute>} />
            <Route path="/question-feedback" element={<QuestionFeedback />} />
            <Route path="/user-feedback" element={<UserFeedback />} />
            <Route path="/camera" element={<CameraUploadPage />} />
            <Route path="/courses/:courseId/homework/:homeworkId" element={<LegacyRoute kind="homework"><HomeworkView /></LegacyRoute>} />
            {/* AI Revision was removed; keep old links working */}
            <Route path="/ai-revision/*" element={<Navigate to="/dashboard" replace />} />
            <Route path="/subscribe/:courseId" element={<LegacyRoute kind="subscribe"><Subscribe /></LegacyRoute>} />
            {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>
          </Layout>
        </NavigationBlockerProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
