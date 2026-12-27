import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Clock } from "lucide-react";

interface StopwatchProps {
  startTime: number;
  initialSeconds?: number;
  onTimeUpdate?: (seconds: number) => void;
}

export const Stopwatch = ({ startTime, initialSeconds = 0, onTimeUpdate }: StopwatchProps) => {
  const [elapsedSeconds, setElapsedSeconds] = useState(initialSeconds);

  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      const elapsed = Math.floor((now - startTime) / 1000) + initialSeconds;
      setElapsedSeconds(elapsed);
      onTimeUpdate?.(elapsed);
    }, 1000);

    return () => clearInterval(interval);
  }, [startTime, initialSeconds, onTimeUpdate]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <Card className="bg-card/50">
      <CardContent className="pt-4 pb-4">
        <div className="flex items-center gap-3">
          <Clock className="h-5 w-5 text-muted-foreground" />
          <div>
            <p className="text-xs text-muted-foreground">Time Elapsed</p>
            <p className="text-2xl font-mono font-bold text-primary">
              {formatTime(elapsedSeconds)}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
