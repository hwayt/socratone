import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getMyQuickStats } from "@/lib/questionAccess";
import { Target, Clock, TrendingUp, CheckCircle } from "lucide-react";

interface QuickStatsProps {
  userId: string;
}

interface Stats {
  totalAttempts: number;
  avgConfidence: number | null;
  totalTimeMinutes: number;
  questionsThisWeek: number;
}

export const DashboardQuickStats = ({ userId }: QuickStatsProps) => {
  const [stats, setStats] = useState<Stats>({
    totalAttempts: 0,
    avgConfidence: null,
    totalTimeMinutes: 0,
    questionsThisWeek: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadStats = async () => {
      try {
        setStats(await getMyQuickStats());
      } catch (error) {
        console.error("Error loading stats:", error);
      } finally {
        setLoading(false);
      }
    };

    if (userId) {
      loadStats();
    }
  }, [userId]);

  if (loading) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[...Array(4)].map((_, i) => (
          <Card key={i} className="animate-pulse">
            <CardHeader className="pb-2">
              <div className="h-4 bg-muted rounded w-24"></div>
            </CardHeader>
            <CardContent>
              <div className="h-8 bg-muted rounded w-16"></div>
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  const statCards = [
    {
      title: "Questions Attempted",
      value: stats.totalAttempts,
      icon: CheckCircle,
      color: "text-green-500",
    },
    {
      title: "This Week",
      value: stats.questionsThisWeek,
      icon: TrendingUp,
      color: "text-blue-500",
    },
    {
      title: "Avg Confidence",
      value: stats.avgConfidence !== null ? `${stats.avgConfidence.toFixed(1)}/5` : "—",
      icon: Target,
      color: "text-amber-500",
    },
    {
      title: "Time Practiced",
      value: stats.totalTimeMinutes > 60 
        ? `${Math.floor(stats.totalTimeMinutes / 60)}h ${stats.totalTimeMinutes % 60}m`
        : `${stats.totalTimeMinutes}m`,
      icon: Clock,
      color: "text-purple-500",
    },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      {statCards.map((stat) => (
        <Card key={stat.title}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {stat.title}
            </CardTitle>
            <stat.icon className={`h-4 w-4 ${stat.color}`} />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stat.value}</div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
};
