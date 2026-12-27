import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from '@/components/ui/carousel';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ArrowRight } from 'lucide-react';
import { coursePath } from "@/lib/coursePath";

interface Course {
  id: string;
  title: string;
  short_description: string | null;
  slug: string;
  cover_image_url: string | null;
}

// Strip HTML tags from description for plain text display
function stripHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return doc.body.textContent || '';
}

export function CourseCarousel() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function fetchCourses() {
      const { data, error } = await supabase
        .from('courses')
        .select('id, title, short_description, slug, cover_image_url')
        .eq('is_public', true)
        .eq('is_active', true)
        .eq('is_archived', false)
        .limit(10);

      if (!error && data) {
        setCourses(data);
      }
      setIsLoading(false);
    }

    fetchCourses();
  }, []);

  if (isLoading) {
    return (
      <div className="flex justify-center py-8">
        <div className="animate-pulse flex gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="w-72 h-48 bg-muted rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  if (courses.length === 0) {
    return null;
  }

  return (
    <div className="w-full max-w-5xl mx-auto px-12">
      <Carousel
        opts={{
          align: 'start',
          loop: true,
        }}
        className="w-full"
      >
        <CarouselContent className="-ml-4">
          {courses.map((course) => (
            <CarouselItem key={course.id} className="pl-4 md:basis-1/2 lg:basis-1/3">
              <Card className="h-full bg-card/80 border-border/50 hover:border-border transition-all duration-300 hover:scale-105 hover:shadow-xl hover:z-10">
                {course.cover_image_url && (
                  <div className="aspect-video w-full overflow-hidden rounded-t-lg">
                    <img
                      loading="lazy"
                      src={course.cover_image_url}
                      alt={course.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <CardContent className={`p-4 ${course.cover_image_url ? '' : 'pt-6'}`}>
                  <h3 className="font-medium text-foreground mb-2">
                    {course.title}
                  </h3>
                  {course.short_description && (
                    <p className="text-sm text-muted-foreground line-clamp-2 mb-3">
                      {course.short_description}
                    </p>
                  )}
                  <Button variant="ghost" size="sm" asChild className="p-0 h-auto text-primary hover:text-primary/80">
                    <Link to={coursePath(course)} className="flex items-center gap-1 text-xs">
                      View course
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            </CarouselItem>
          ))}
        </CarouselContent>
        <CarouselPrevious className="-left-4" />
        <CarouselNext className="-right-4" />
      </Carousel>
    </div>
  );
}
