import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllPages } from "@/lib/fetchAllPages";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Loader2, DollarSign, Zap, MessageSquare, TrendingUp, Users } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend, LineChart, Line } from "recharts";
import { format, subDays, startOfDay, endOfDay } from "date-fns";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface UsageRecord {
  id: string;
  model: string;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  estimated_cost_usd: number;
  endpoint: string;
  use_case: string;
  user_id: string | null;
  question_id: string | null;
  created_at: string;
}

interface CourseCost {
  course: string;
  cost: number;
  tokens: number;
  calls: number;
}

interface UserCost {
  userId: string;
  name: string;
  email: string;
  cost: number;
  tokens: number;
  calls: number;
  feedbackCalls: number;
  conversationCalls: number;
}

const COLORS = ['hsl(var(--primary))', 'hsl(var(--secondary))', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6'];

export function ApiCostAnalytics() {
  const [loading, setLoading] = useState(true);
  const [usageData, setUsageData] = useState<UsageRecord[]>([]);
  const [timeRange, setTimeRange] = useState<'7' | '30' | '90' | 'all'>('30');
  const [courses, setCourses] = useState<Record<string, string>>({});
  const [questions, setQuestions] = useState<Record<string, { title: string; topic_id: string }>>({});
  const [topics, setTopics] = useState<Record<string, { name: string; course_id: string }>>({});
  const [users, setUsers] = useState<Record<string, { name: string; email: string }>>({});

  useEffect(() => {
    loadData();
  }, [timeRange]);

  const loadData = async () => {
    setLoading(true);
    try {
      // Load usage data. Paged: a single select stops at 1,000 rows.
      const startDate = timeRange !== 'all'
        ? startOfDay(subDays(new Date(), parseInt(timeRange))).toISOString()
        : null;
      const usage = await fetchAllPages((from, to) => {
        let query = supabase
          .from('openai_api_usage')
          .select('*')
          .order('created_at', { ascending: false })
          .order('id');
        if (startDate) query = query.gte('created_at', startDate);
        return query.range(from, to);
      });

      // Load courses, topics, questions, and users for mapping
      const [coursesRes, topicsRes, questionsRes, usersRes] = await Promise.all([
        supabase.from('courses').select('id, title'),
        supabase.from('topics').select('id, name, course_id'),
        supabase.from('questions').select('id, title, topic_id'),
        supabase.from('profiles').select('id, name, email'),
      ]);

      const coursesMap: Record<string, string> = {};
      coursesRes.data?.forEach(c => { coursesMap[c.id] = c.title; });

      const topicsMap: Record<string, { name: string; course_id: string }> = {};
      topicsRes.data?.forEach(t => { topicsMap[t.id] = { name: t.name, course_id: t.course_id }; });

      const questionsMap: Record<string, { title: string; topic_id: string }> = {};
      questionsRes.data?.forEach(q => { questionsMap[q.id] = { title: q.title, topic_id: q.topic_id }; });

      const usersMap: Record<string, { name: string; email: string }> = {};
      usersRes.data?.forEach(u => { usersMap[u.id] = { name: u.name, email: u.email }; });

      setCourses(coursesMap);
      setTopics(topicsMap);
      setQuestions(questionsMap);
      setUsers(usersMap);
      setUsageData(usage || []);
    } catch (error) {
      console.error('Error loading API usage data:', error);
    } finally {
      setLoading(false);
    }
  };

  // Calculate totals
  const totalCost = usageData.reduce((sum, r) => sum + Number(r.estimated_cost_usd), 0);
  const totalTokens = usageData.reduce((sum, r) => sum + r.total_tokens, 0);
  const totalCalls = usageData.length;

  // Group by use case
  const useCaseData = usageData.reduce((acc, r) => {
    const useCase = r.use_case || 'unknown';
    if (!acc[useCase]) {
      acc[useCase] = { name: useCase, cost: 0, tokens: 0, calls: 0 };
    }
    acc[useCase].cost += Number(r.estimated_cost_usd);
    acc[useCase].tokens += r.total_tokens;
    acc[useCase].calls += 1;
    return acc;
  }, {} as Record<string, { name: string; cost: number; tokens: number; calls: number }>);

  const useCaseChartData = Object.values(useCaseData).sort((a, b) => b.cost - a.cost);

  // Group by model
  const modelData = usageData.reduce((acc, r) => {
    if (!acc[r.model]) {
      acc[r.model] = { name: r.model, cost: 0, tokens: 0, calls: 0 };
    }
    acc[r.model].cost += Number(r.estimated_cost_usd);
    acc[r.model].tokens += r.total_tokens;
    acc[r.model].calls += 1;
    return acc;
  }, {} as Record<string, { name: string; cost: number; tokens: number; calls: number }>);

  const modelChartData = Object.values(modelData).sort((a, b) => b.cost - a.cost);

  // Group by course (via question -> topic -> course)
  const courseCosts: Record<string, CourseCost> = {};
  usageData.forEach(r => {
    let courseName = 'Unknown';
    if (r.question_id && questions[r.question_id]) {
      const topicId = questions[r.question_id].topic_id;
      if (topicId && topics[topicId]) {
        const courseId = topics[topicId].course_id;
        if (courseId && courses[courseId]) {
          courseName = courses[courseId];
        }
      }
    }
    if (!courseCosts[courseName]) {
      courseCosts[courseName] = { course: courseName, cost: 0, tokens: 0, calls: 0 };
    }
    courseCosts[courseName].cost += Number(r.estimated_cost_usd);
    courseCosts[courseName].tokens += r.total_tokens;
    courseCosts[courseName].calls += 1;
  });

  const courseChartData = Object.values(courseCosts).sort((a, b) => b.cost - a.cost);

  // Group by user
  const userCosts: Record<string, UserCost> = {};
  usageData.forEach(r => {
    const userId = r.user_id || 'anonymous';
    if (!userCosts[userId]) {
      const userInfo = users[userId] || { name: 'Anonymous', email: 'N/A' };
      userCosts[userId] = { 
        userId, 
        name: userInfo.name, 
        email: userInfo.email,
        cost: 0, 
        tokens: 0, 
        calls: 0,
        feedbackCalls: 0,
        conversationCalls: 0
      };
    }
    userCosts[userId].cost += Number(r.estimated_cost_usd);
    userCosts[userId].tokens += r.total_tokens;
    userCosts[userId].calls += 1;
    if (r.use_case === 'feedback') {
      userCosts[userId].feedbackCalls += 1;
    } else if (r.use_case === 'conversation') {
      userCosts[userId].conversationCalls += 1;
    }
  });

  const userChartData = Object.values(userCosts).sort((a, b) => b.cost - a.cost);
  const topUsers = userChartData.slice(0, 10); // Top 10 users by cost

  // Group by day for trend chart
  const dailyData = usageData.reduce((acc, r) => {
    const day = format(new Date(r.created_at), 'MMM dd');
    if (!acc[day]) {
      acc[day] = { date: day, cost: 0, calls: 0 };
    }
    acc[day].cost += Number(r.estimated_cost_usd);
    acc[day].calls += 1;
    return acc;
  }, {} as Record<string, { date: string; cost: number; calls: number }>);

  const dailyChartData = Object.values(dailyData).reverse();

  if (loading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header with time range selector */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold">API Cost Analytics</h3>
          <p className="text-sm text-muted-foreground">Monitor OpenAI API usage and costs</p>
        </div>
        <Select value={timeRange} onValueChange={(v) => setTimeRange(v as typeof timeRange)}>
          <SelectTrigger className="w-[140px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="7">Last 7 days</SelectItem>
            <SelectItem value="30">Last 30 days</SelectItem>
            <SelectItem value="90">Last 90 days</SelectItem>
            <SelectItem value="all">All time</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <DollarSign className="h-4 w-4 text-green-500" />
              Total Cost
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">${totalCost.toFixed(4)}</div>
            <p className="text-xs text-muted-foreground">Estimated USD</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <Zap className="h-4 w-4 text-yellow-500" />
              Total Tokens
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalTokens.toLocaleString()}</div>
            <p className="text-xs text-muted-foreground">Input + Output</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-blue-500" />
              API Calls
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalCalls.toLocaleString()}</div>
            <p className="text-xs text-muted-foreground">Total requests</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-purple-500" />
              Avg Cost/Call
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              ${totalCalls > 0 ? (totalCost / totalCalls).toFixed(4) : '0.0000'}
            </div>
            <p className="text-xs text-muted-foreground">Per request</p>
          </CardContent>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Daily trend */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Daily Cost Trend</CardTitle>
          </CardHeader>
          <CardContent>
            {dailyChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={250}>
                <LineChart data={dailyChartData}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="date" tick={{ fontSize: 12 }} className="fill-muted-foreground" />
                  <YAxis tick={{ fontSize: 12 }} className="fill-muted-foreground" tickFormatter={(v) => `$${v.toFixed(2)}`} />
                  <Tooltip 
                    formatter={(value: number) => [`$${value.toFixed(4)}`, 'Cost']}
                    contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}
                  />
                  <Line type="monotone" dataKey="cost" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-[250px] flex items-center justify-center text-muted-foreground">
                No data available
              </div>
            )}
          </CardContent>
        </Card>

        {/* Cost by use case */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Cost by Use Case</CardTitle>
          </CardHeader>
          <CardContent>
            {useCaseChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={250}>
                <PieChart>
                  <Pie
                    data={useCaseChartData}
                    dataKey="cost"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={80}
                    label={({ name, percent }) => `${name} (${(percent * 100).toFixed(0)}%)`}
                    labelLine={{ strokeWidth: 1 }}
                  >
                    {useCaseChartData.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value: number) => `$${value.toFixed(4)}`} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-[250px] flex items-center justify-center text-muted-foreground">
                No data available
              </div>
            )}
          </CardContent>
        </Card>

        {/* Cost by model */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Cost by Model</CardTitle>
          </CardHeader>
          <CardContent>
            {modelChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={modelChartData} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis type="number" tick={{ fontSize: 12 }} tickFormatter={(v) => `$${v.toFixed(2)}`} />
                  <YAxis type="category" dataKey="name" tick={{ fontSize: 10 }} width={120} />
                  <Tooltip formatter={(value: number) => `$${value.toFixed(4)}`} />
                  <Bar dataKey="cost" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-[250px] flex items-center justify-center text-muted-foreground">
                No data available
              </div>
            )}
          </CardContent>
        </Card>

        {/* Cost by course */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Cost by Course</CardTitle>
          </CardHeader>
          <CardContent>
            {courseChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={courseChartData} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis type="number" tick={{ fontSize: 12 }} tickFormatter={(v) => `$${v.toFixed(2)}`} />
                  <YAxis type="category" dataKey="course" tick={{ fontSize: 10 }} width={120} />
                  <Tooltip formatter={(value: number) => `$${value.toFixed(4)}`} />
                  <Bar dataKey="cost" fill="hsl(var(--secondary))" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-[250px] flex items-center justify-center text-muted-foreground">
                No data available
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Per-User Breakdown */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <Users className="h-4 w-4" />
            Cost by User (Top 10)
          </CardTitle>
          <CardDescription>Identify high-usage students</CardDescription>
        </CardHeader>
        <CardContent>
          {topUsers.length > 0 ? (
            <div className="space-y-4">
              {/* Bar chart for top users */}
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={topUsers} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis type="number" tick={{ fontSize: 12 }} tickFormatter={(v) => `$${v.toFixed(2)}`} />
                  <YAxis 
                    type="category" 
                    dataKey="name" 
                    tick={{ fontSize: 10 }} 
                    width={100}
                    tickFormatter={(v) => v.length > 12 ? `${v.slice(0, 12)}...` : v}
                  />
                  <Tooltip 
                    formatter={(value: number) => `$${value.toFixed(4)}`}
                    labelFormatter={(label) => {
                      const user = topUsers.find(u => u.name === label);
                      return user ? `${user.name} (${user.email})` : label;
                    }}
                  />
                  <Bar dataKey="cost" fill="#10B981" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>

              {/* Detailed table */}
              <div className="border rounded-lg overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>User</TableHead>
                      <TableHead className="text-right">Calls</TableHead>
                      <TableHead className="text-right">Feedback</TableHead>
                      <TableHead className="text-right">Conversation</TableHead>
                      <TableHead className="text-right">Tokens</TableHead>
                      <TableHead className="text-right">Cost</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {topUsers.map((user) => (
                      <TableRow key={user.userId}>
                        <TableCell>
                          <div>
                            <div className="font-medium">{user.name}</div>
                            <div className="text-xs text-muted-foreground">{user.email}</div>
                          </div>
                        </TableCell>
                        <TableCell className="text-right">{user.calls}</TableCell>
                        <TableCell className="text-right">{user.feedbackCalls}</TableCell>
                        <TableCell className="text-right">{user.conversationCalls}</TableCell>
                        <TableCell className="text-right">{user.tokens.toLocaleString()}</TableCell>
                        <TableCell className="text-right">
                          <Badge variant={user.cost > 0.1 ? "destructive" : "secondary"}>
                            ${user.cost.toFixed(4)}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              
              {userChartData.length > 10 && (
                <p className="text-xs text-muted-foreground text-center">
                  Showing top 10 of {userChartData.length} users
                </p>
              )}
            </div>
          ) : (
            <div className="h-[200px] flex items-center justify-center text-muted-foreground">
              No user-specific data available
            </div>
          )}
        </CardContent>
      </Card>

      {/* Detailed breakdown table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Use Case Breakdown</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {useCaseChartData.map((item, i) => (
              <div key={item.name} className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
                <div className="flex items-center gap-3">
                  <div 
                    className="w-3 h-3 rounded-full" 
                    style={{ backgroundColor: COLORS[i % COLORS.length] }}
                  />
                  <div>
                    <span className="font-medium capitalize">{item.name}</span>
                    <p className="text-xs text-muted-foreground">
                      {item.calls} calls · {item.tokens.toLocaleString()} tokens
                    </p>
                  </div>
                </div>
                <Badge variant="secondary">${item.cost.toFixed(4)}</Badge>
              </div>
            ))}
            {useCaseChartData.length === 0 && (
              <p className="text-center text-muted-foreground py-4">No usage data recorded yet</p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}