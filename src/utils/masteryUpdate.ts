import { supabase } from "@/integrations/supabase/client";

interface MasteryUpdateParams {
  userId: string;
  questionId: string;
  attemptScore: number; // 0..1 normalized score
}

/**
 * Updates syllabus mastery scores for a user after completing a question.
 * Uses Exponential Moving Average (EMA) for smooth updates.
 */
export const updateSyllabusMastery = async ({ 
  userId, 
  questionId, 
  attemptScore 
}: MasteryUpdateParams): Promise<void> => {
  try {
    // Get the course ID from the question's topic
    const { data: questionData } = await supabase
      .from("questions")
      .select("topic_id, topics(course_id)")
      .eq("id", questionId)
      .single();

    if (!questionData?.topics?.course_id) {
      return;
    }

    const courseId = (questionData.topics as any).course_id;

    // Check if syllabus tracking is enabled for this course
    const { data: course } = await supabase
      .from("courses")
      .select("enable_syllabus_tracking")
      .eq("id", courseId)
      .single();

    if (!course?.enable_syllabus_tracking) {
      return;
    }

    // Get syllabus items mapped to this question
    const { data: mappings } = await supabase
      .from("question_syllabus_map")
      .select("syllabus_item_id, weight")
      .eq("question_id", questionId);

    if (!mappings || mappings.length === 0) {
      return;
    }

    // Update mastery for each mapped syllabus item
    const ALPHA_BASE = 0.25; // Base learning rate

    for (const mapping of mappings) {
      const { syllabus_item_id, weight } = mapping;
      
      // Calculate effective alpha (learning rate) based on weight
      const effectiveAlpha = ALPHA_BASE * Math.max(0.25, Math.min(1.5, weight));

      // Get existing mastery record
      const { data: existingMastery } = await supabase
        .from("user_syllabus_mastery")
        .select("*")
        .eq("user_id", userId)
        .eq("course_id", courseId)
        .eq("syllabus_item_id", syllabus_item_id)
        .maybeSingle();

      let newMasteryScore: number;
      let newAttemptCount: number;
      let newStatus: 'not_started' | 'learning' | 'secure' | 'needs_review';

      if (existingMastery) {
        // EMA update: new = (1 - alpha) * old + alpha * attempt_score
        newMasteryScore = (1 - effectiveAlpha) * existingMastery.mastery_score + effectiveAlpha * attemptScore;
        newAttemptCount = existingMastery.attempt_count + 1;

        // Determine status
        if (newMasteryScore < 0.4) {
          newStatus = 'learning';
        } else if (newMasteryScore < 0.75) {
          newStatus = 'learning';
        } else {
          newStatus = 'secure';
        }

        // Check for needs_review: if was secure and now dropped below 0.65
        if (existingMastery.status === 'secure' && newMasteryScore < 0.65 && newAttemptCount >= 3) {
          newStatus = 'needs_review';
        }

        // Update existing record
        await supabase
          .from("user_syllabus_mastery")
          .update({
            mastery_score: newMasteryScore,
            attempt_count: newAttemptCount,
            status: newStatus,
            last_attempt_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("user_id", userId)
          .eq("course_id", courseId)
          .eq("syllabus_item_id", syllabus_item_id);

      } else {
        // Create new mastery record
        newMasteryScore = attemptScore * effectiveAlpha; // Start from 0, apply first EMA
        newAttemptCount = 1;
        newStatus = newMasteryScore < 0.4 ? 'learning' : 'learning';

        await supabase
          .from("user_syllabus_mastery")
          .insert({
            user_id: userId,
            course_id: courseId,
            syllabus_item_id: syllabus_item_id,
            mastery_score: newMasteryScore,
            attempt_count: newAttemptCount,
            status: newStatus,
            last_attempt_at: new Date().toISOString(),
          });
      }

    }
  } catch (error) {
    console.error("Error updating syllabus mastery:", error);
    // Don't throw - mastery update failure shouldn't block the main flow
  }
};

/**
 * Estimates an attempt score based on AI feedback or completion status.
 * Returns a value between 0 and 1.
 */
export const estimateAttemptScore = (
  aiFeedback: string | null,
  transcript: Array<{ role: string; text: string }> | null
): number => {
  // If no transcript, assume incomplete/poor attempt
  if (!transcript || transcript.length === 0) {
    return 0.3;
  }

  // Base score for having a conversation
  let score = 0.5;

  // Boost for longer conversations (more engagement)
  const conversationLength = transcript.length;
  if (conversationLength >= 10) {
    score += 0.1;
  } else if (conversationLength >= 6) {
    score += 0.05;
  }

  // Analyze AI feedback if available for sentiment
  if (aiFeedback) {
    const lowerFeedback = aiFeedback.toLowerCase();
    
    // Positive indicators
    if (lowerFeedback.includes('excellent') || lowerFeedback.includes('outstanding')) {
      score += 0.3;
    } else if (lowerFeedback.includes('good') || lowerFeedback.includes('well done') || lowerFeedback.includes('great')) {
      score += 0.2;
    } else if (lowerFeedback.includes('correct') || lowerFeedback.includes('right approach')) {
      score += 0.15;
    }

    // Negative indicators
    if (lowerFeedback.includes('incorrect') || lowerFeedback.includes('wrong')) {
      score -= 0.15;
    }
    if (lowerFeedback.includes('need improvement') || lowerFeedback.includes('needs work')) {
      score -= 0.1;
    }
  }

  // Clamp to 0..1
  return Math.max(0, Math.min(1, score));
};
