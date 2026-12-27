import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { StarRating } from "@/components/StarRating";
import { Star, MessageSquare, Edit2, Trash2, User, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface Review {
  id: string;
  rating: number;
  review_text: string | null;
  is_anonymous: boolean;
  created_at: string;
  user_id: string;
  profile: {
    name: string;
  } | null;
}

interface CourseReviewsProps {
  courseId: string;
  isEnrolled: boolean;
}

export const CourseReviews = ({ courseId, isEnrolled }: CourseReviewsProps) => {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [userReview, setUserReview] = useState<Review | null>(null);
  const [isWriting, setIsWriting] = useState(false);
  const [rating, setRating] = useState(0);
  const [reviewText, setReviewText] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  useEffect(() => {
    loadReviews();
    checkCurrentUser();
  }, [courseId]);

  const checkCurrentUser = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    setUserId(user?.id || null);
  };

  const loadReviews = async () => {
    try {
      const { data, error } = await supabase
        .from("course_reviews")
        .select(`
          id,
          rating,
          review_text,
          is_anonymous,
          created_at,
          user_id,
          profile:profiles(name)
        `)
        .eq("course_id", courseId)
        .order("created_at", { ascending: false });

      if (error) throw error;

      const formattedReviews = (data || []).map(r => ({
        ...r,
        profile: Array.isArray(r.profile) ? r.profile[0] : r.profile
      }));

      setReviews(formattedReviews);

      // Check if current user has a review
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const existingReview = formattedReviews.find(r => r.user_id === user.id);
        if (existingReview) {
          setUserReview(existingReview);
        }
      }
    } catch (error) {
      console.error("Error loading reviews:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitReview = async () => {
    if (rating === 0) {
      toast.error("Please select a rating");
      return;
    }

    setSubmitting(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        toast.error("You must be logged in to leave a review");
        return;
      }

      if (userReview) {
        // Update existing review
        const { error } = await supabase
          .from("course_reviews")
          .update({
            rating,
            review_text: reviewText.trim() || null,
            is_anonymous: isAnonymous,
            updated_at: new Date().toISOString()
          })
          .eq("id", userReview.id);

        if (error) throw error;
        toast.success("Review updated!");
      } else {
        // Create new review
        const { error } = await supabase
          .from("course_reviews")
          .insert({
            course_id: courseId,
            user_id: user.id,
            rating,
            review_text: reviewText.trim() || null,
            is_anonymous: isAnonymous
          });

        if (error) throw error;
        toast.success("Review submitted!");
      }

      setIsWriting(false);
      setRating(0);
      setReviewText("");
      setIsAnonymous(false);
      loadReviews();
    } catch (error: any) {
      console.error("Error submitting review:", error);
      toast.error(error.message || "Failed to submit review");
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditReview = () => {
    if (userReview) {
      setRating(userReview.rating);
      setReviewText(userReview.review_text || "");
      setIsAnonymous(userReview.is_anonymous);
      setIsWriting(true);
    }
  };

  const handleDeleteReview = async () => {
    if (!userReview) return;

    try {
      const { error } = await supabase
        .from("course_reviews")
        .delete()
        .eq("id", userReview.id);

      if (error) throw error;
      
      toast.success("Review deleted");
      setUserReview(null);
      setDeleteDialogOpen(false);
      loadReviews();
    } catch (error: any) {
      console.error("Error deleting review:", error);
      toast.error("Failed to delete review");
    }
  };

  const averageRating = reviews.length > 0
    ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
    : 0;

  if (loading) {
    return (
      <Card>
        <CardContent className="p-6">
          <div className="animate-pulse space-y-4">
            <div className="h-6 bg-muted rounded w-1/4"></div>
            <div className="h-20 bg-muted rounded"></div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-4">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <MessageSquare className="h-5 w-5 text-primary" />
            <CardTitle className="text-lg">Student Reviews</CardTitle>
            {reviews.length > 0 && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <div className="flex items-center gap-1">
                  <Star className="h-4 w-4 fill-primary text-primary" />
                  <span className="font-medium text-foreground">{averageRating.toFixed(1)}</span>
                </div>
                <span>•</span>
                <span>{reviews.length} review{reviews.length !== 1 ? 's' : ''}</span>
              </div>
            )}
          </div>
          
          {isEnrolled && !isWriting && !userReview && (
            <Button size="sm" onClick={() => setIsWriting(true)}>
              <Star className="h-4 w-4 mr-2" />
              Write a Review
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Write/Edit Review Form */}
        {isWriting && (
          <div className="p-4 bg-muted/50 rounded-lg space-y-4 border">
            <div className="space-y-2">
              <label className="text-sm font-medium">Your Rating</label>
              <StarRating rating={rating} onRatingChange={setRating} />
            </div>
            
            <div className="space-y-2">
              <label className="text-sm font-medium">Your Review (optional)</label>
              <Textarea
                value={reviewText}
                onChange={(e) => setReviewText(e.target.value)}
                placeholder="Share your experience with this course..."
                rows={3}
              />
            </div>

            <div className="flex items-center space-x-2">
              <Checkbox
                id="anonymous"
                checked={isAnonymous}
                onCheckedChange={(checked) => setIsAnonymous(checked === true)}
              />
              <label
                htmlFor="anonymous"
                className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 flex items-center gap-1"
              >
                <EyeOff className="h-3 w-3" />
                Post anonymously
              </label>
            </div>

            <div className="flex gap-2">
              <Button onClick={handleSubmitReview} disabled={submitting || rating === 0}>
                {submitting ? "Submitting..." : userReview ? "Update Review" : "Submit Review"}
              </Button>
              <Button 
                variant="outline" 
                onClick={() => {
                  setIsWriting(false);
                  setRating(0);
                  setReviewText("");
                  setIsAnonymous(false);
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}

        {/* User's existing review */}
        {userReview && !isWriting && (
          <div className="p-4 bg-primary/5 rounded-lg border border-primary/20">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-medium">Your Review</span>
                  {userReview.is_anonymous && (
                    <span className="text-xs text-muted-foreground flex items-center gap-1">
                      <EyeOff className="h-3 w-3" />
                      Anonymous
                    </span>
                  )}
                  <StarRating rating={userReview.rating} readonly size="sm" />
                </div>
                {userReview.review_text && (
                  <p className="text-sm text-muted-foreground">{userReview.review_text}</p>
                )}
              </div>
              <div className="flex gap-1">
                <Button variant="ghost" size="icon" onClick={handleEditReview}>
                  <Edit2 className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="icon" onClick={() => setDeleteDialogOpen(true)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Reviews List */}
        {reviews.length === 0 ? (
          <p className="text-muted-foreground text-center py-4">
            No reviews yet. {isEnrolled && "Be the first to leave a review!"}
          </p>
        ) : (
          <div className="space-y-4">
            {reviews
              .filter(r => r.user_id !== userId) // Don't show user's own review in the list
              .map((review) => (
                <div key={review.id} className="flex gap-3 pb-4 border-b last:border-b-0 last:pb-0">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-muted flex items-center justify-center">
                    {review.is_anonymous ? (
                      <EyeOff className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <User className="h-4 w-4 text-muted-foreground" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-sm">
                        {review.is_anonymous ? "Anonymous" : (review.profile?.name || "Anonymous")}
                      </span>
                      <StarRating rating={review.rating} readonly size="sm" />
                      <span className="text-xs text-muted-foreground">
                        {format(new Date(review.created_at), "MMM d, yyyy")}
                      </span>
                    </div>
                    {review.review_text && (
                      <p className="text-sm text-muted-foreground">{review.review_text}</p>
                    )}
                  </div>
                </div>
              ))}
          </div>
        )}
      </CardContent>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Review</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete your review? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteReview}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
};
