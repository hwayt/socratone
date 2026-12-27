export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      analytics_daily_question: {
        Row: {
          attempts_count: number | null
          avg_confidence: number | null
          avg_difficulty: number | null
          avg_quality: number | null
          avg_time_seconds: number | null
          created_at: string
          date: string
          id: string
          question_id: string
        }
        Insert: {
          attempts_count?: number | null
          avg_confidence?: number | null
          avg_difficulty?: number | null
          avg_quality?: number | null
          avg_time_seconds?: number | null
          created_at?: string
          date?: string
          id?: string
          question_id: string
        }
        Update: {
          attempts_count?: number | null
          avg_confidence?: number | null
          avg_difficulty?: number | null
          avg_quality?: number | null
          avg_time_seconds?: number | null
          created_at?: string
          date?: string
          id?: string
          question_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "analytics_daily_question_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "question_feedback_summary"
            referencedColumns: ["question_id"]
          },
          {
            foreignKeyName: "analytics_daily_question_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
        ]
      }
      attempt_assessments: {
        Row: {
          attempt_id: string
          created_at: string
          id: string
          model: string | null
          overall: number | null
          question_id: string
          reached_answer: boolean | null
          rubric_version: string
          scores: Json
          source: string
          updated_at: string
          user_id: string
        }
        Insert: {
          attempt_id: string
          created_at?: string
          id?: string
          model?: string | null
          overall?: number | null
          question_id: string
          reached_answer?: boolean | null
          rubric_version: string
          scores?: Json
          source: string
          updated_at?: string
          user_id: string
        }
        Update: {
          attempt_id?: string
          created_at?: string
          id?: string
          model?: string | null
          overall?: number | null
          question_id?: string
          reached_answer?: boolean | null
          rubric_version?: string
          scores?: Json
          source?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attempt_assessments_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attempt_assessments_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "question_feedback_summary"
            referencedColumns: ["question_id"]
          },
          {
            foreignKeyName: "attempt_assessments_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
        ]
      }
      attempts: {
        Row: {
          ai_feedback: string | null
          ai_mode_enabled: boolean | null
          completed_at: string | null
          completed_at_from_client: boolean
          created_at: string
          duration_seconds: number | null
          ended_at: string | null
          id: string
          images: string[] | null
          last_resumed_at: string | null
          question_id: string
          started_at: string
          transcript: string | null
          user_feedback: string | null
          user_id: string
          whiteboard_png: string | null
        }
        Insert: {
          ai_feedback?: string | null
          ai_mode_enabled?: boolean | null
          completed_at?: string | null
          completed_at_from_client?: boolean
          created_at?: string
          duration_seconds?: number | null
          ended_at?: string | null
          id?: string
          images?: string[] | null
          last_resumed_at?: string | null
          question_id: string
          started_at?: string
          transcript?: string | null
          user_feedback?: string | null
          user_id: string
          whiteboard_png?: string | null
        }
        Update: {
          ai_feedback?: string | null
          ai_mode_enabled?: boolean | null
          completed_at?: string | null
          completed_at_from_client?: boolean
          created_at?: string
          duration_seconds?: number | null
          ended_at?: string | null
          id?: string
          images?: string[] | null
          last_resumed_at?: string | null
          question_id?: string
          started_at?: string
          transcript?: string | null
          user_feedback?: string | null
          user_id?: string
          whiteboard_png?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "attempts_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "question_feedback_summary"
            referencedColumns: ["question_id"]
          },
          {
            foreignKeyName: "attempts_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attempts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      auth_otp_codes: {
        Row: {
          attempts: number
          code_hash: string
          created_at: string
          email: string
          expires_at: string
          id: string
          used_at: string | null
        }
        Insert: {
          attempts?: number
          code_hash: string
          created_at?: string
          email: string
          expires_at: string
          id?: string
          used_at?: string | null
        }
        Update: {
          attempts?: number
          code_hash?: string
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          used_at?: string | null
        }
        Relationships: []
      }
      auth_rate_limits: {
        Row: {
          action: string
          attempt_count: number
          email: string
          id: string
          last_attempt: string
          window_start: string
        }
        Insert: {
          action: string
          attempt_count?: number
          email: string
          id?: string
          last_attempt?: string
          window_start?: string
        }
        Update: {
          action?: string
          attempt_count?: number
          email?: string
          id?: string
          last_attempt?: string
          window_start?: string
        }
        Relationships: []
      }
      course_about_blocks: {
        Row: {
          body_content: string
          color_theme: Database["public"]["Enums"]["about_block_color_theme"]
          course_id: string
          created_at: string
          display_order: number
          heading: string
          id: string
          is_enabled: boolean
          updated_at: string
        }
        Insert: {
          body_content?: string
          color_theme?: Database["public"]["Enums"]["about_block_color_theme"]
          course_id: string
          created_at?: string
          display_order?: number
          heading: string
          id?: string
          is_enabled?: boolean
          updated_at?: string
        }
        Update: {
          body_content?: string
          color_theme?: Database["public"]["Enums"]["about_block_color_theme"]
          course_id?: string
          created_at?: string
          display_order?: number
          heading?: string
          id?: string
          is_enabled?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_about_blocks_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_disclaimer_acceptances: {
        Row: {
          accepted_at: string
          course_id: string
          id: string
          user_id: string
        }
        Insert: {
          accepted_at?: string
          course_id: string
          id?: string
          user_id: string
        }
        Update: {
          accepted_at?: string
          course_id?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_disclaimer_acceptances_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_discount_codes: {
        Row: {
          billing_interval: string
          code: string
          course_id: string
          created_at: string | null
          discount_type: string
          discount_value: number
          expires_at: string | null
          id: string
          is_active: boolean | null
          max_uses: number | null
          stripe_coupon_id: string | null
          updated_at: string | null
          use_count: number | null
        }
        Insert: {
          billing_interval: string
          code: string
          course_id: string
          created_at?: string | null
          discount_type: string
          discount_value: number
          expires_at?: string | null
          id?: string
          is_active?: boolean | null
          max_uses?: number | null
          stripe_coupon_id?: string | null
          updated_at?: string | null
          use_count?: number | null
        }
        Update: {
          billing_interval?: string
          code?: string
          course_id?: string
          created_at?: string | null
          discount_type?: string
          discount_value?: number
          expires_at?: string | null
          id?: string
          is_active?: boolean | null
          max_uses?: number | null
          stripe_coupon_id?: string | null
          updated_at?: string | null
          use_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "course_discount_codes_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_documents: {
        Row: {
          content: string
          content_format: string
          course_id: string
          created_at: string
          display_order: number
          id: string
          requires_subscription: boolean
          slug: string | null
          title: string
          updated_at: string
        }
        Insert: {
          content: string
          content_format?: string
          course_id: string
          created_at?: string
          display_order?: number
          id?: string
          requires_subscription?: boolean
          slug?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          content?: string
          content_format?: string
          course_id?: string
          created_at?: string
          display_order?: number
          id?: string
          requires_subscription?: boolean
          slug?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_documents_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_email_invites: {
        Row: {
          accepted_at: string | null
          course_id: string
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          status: string
          token: string
        }
        Insert: {
          accepted_at?: string | null
          course_id: string
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          status?: string
          token: string
        }
        Update: {
          accepted_at?: string | null
          course_id?: string
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          status?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_email_invites_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_enrollments: {
        Row: {
          course_id: string
          enrolled_at: string
          id: string
          status: string
          user_id: string
        }
        Insert: {
          course_id: string
          enrolled_at?: string
          id?: string
          status?: string
          user_id: string
        }
        Update: {
          course_id?: string
          enrolled_at?: string
          id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_enrollments_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_enrollments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      course_invite_codes: {
        Row: {
          code: string
          course_id: string
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          is_active: boolean
          max_uses: number | null
          use_count: number
        }
        Insert: {
          code: string
          course_id: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean
          max_uses?: number | null
          use_count?: number
        }
        Update: {
          code?: string
          course_id?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean
          max_uses?: number | null
          use_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "course_invite_codes_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_members: {
        Row: {
          course_id: string
          created_at: string
          id: string
          role: Database["public"]["Enums"]["course_role"]
          user_id: string
        }
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["course_role"]
          user_id: string
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["course_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_members_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      course_reviews: {
        Row: {
          course_id: string
          created_at: string
          id: string
          is_anonymous: boolean
          rating: number
          review_text: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          is_anonymous?: boolean
          rating: number
          review_text?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          is_anonymous?: boolean
          rating?: number
          review_text?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_reviews_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_reviews_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      courses: {
        Row: {
          access_type: string
          annual_auto_renew: boolean | null
          annual_price_cents: number | null
          contact_email: string | null
          cover_image_url: string | null
          created_at: string
          creator_id: string | null
          description: string | null
          description_format: string
          disclaimer_text: string | null
          enable_syllabus_tracking: boolean | null
          feedback_subject_prompt: string | null
          free_trial_days: number | null
          id: string
          is_active: boolean
          is_archived: boolean
          is_paid: boolean | null
          is_public: boolean
          monthly_price_cents: number | null
          short_description: string | null
          show_homework: boolean | null
          show_practice_mode: boolean
          slug: string
          stripe_product_id: string | null
          subject_prompt: string | null
          termination_subject_prompt: string | null
          title: string
          updated_at: string
        }
        Insert: {
          access_type?: string
          annual_auto_renew?: boolean | null
          annual_price_cents?: number | null
          contact_email?: string | null
          cover_image_url?: string | null
          created_at?: string
          creator_id?: string | null
          description?: string | null
          description_format?: string
          disclaimer_text?: string | null
          enable_syllabus_tracking?: boolean | null
          feedback_subject_prompt?: string | null
          free_trial_days?: number | null
          id?: string
          is_active?: boolean
          is_archived?: boolean
          is_paid?: boolean | null
          is_public?: boolean
          monthly_price_cents?: number | null
          short_description?: string | null
          show_homework?: boolean | null
          show_practice_mode?: boolean
          slug: string
          stripe_product_id?: string | null
          subject_prompt?: string | null
          termination_subject_prompt?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          access_type?: string
          annual_auto_renew?: boolean | null
          annual_price_cents?: number | null
          contact_email?: string | null
          cover_image_url?: string | null
          created_at?: string
          creator_id?: string | null
          description?: string | null
          description_format?: string
          disclaimer_text?: string | null
          enable_syllabus_tracking?: boolean | null
          feedback_subject_prompt?: string | null
          free_trial_days?: number | null
          id?: string
          is_active?: boolean
          is_archived?: boolean
          is_paid?: boolean | null
          is_public?: boolean
          monthly_price_cents?: number | null
          short_description?: string | null
          show_homework?: boolean | null
          show_practice_mode?: boolean
          slug?: string
          stripe_product_id?: string | null
          subject_prompt?: string | null
          termination_subject_prompt?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "courses_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      creator_submissions: {
        Row: {
          admin_comment: string | null
          answer_format: string | null
          answer_images: string[] | null
          attachment_url: string | null
          created_at: string
          creator_id: string
          difficulty_hint: number | null
          extract_content: string | null
          extract_description: string | null
          extract_format: string | null
          extract_instructions: string | null
          extract_subscription_details: string | null
          extract_subscription_needed: boolean | null
          extract_time_minutes: number | null
          extract_title: string | null
          extract_url: string | null
          has_extract: boolean | null
          hint_images: Json | null
          hints: Json
          id: string
          model_answer: string
          notes_to_gpt: string | null
          original_submission_id: string | null
          parent_question_format: string | null
          parent_question_id: string | null
          parent_question_text: string | null
          part_number: number | null
          question_format: string | null
          question_images: string[] | null
          question_text: string
          shared_text_sections: Json | null
          status: string
          submission_group_id: string | null
          title: string
          topic_id: string
        }
        Insert: {
          admin_comment?: string | null
          answer_format?: string | null
          answer_images?: string[] | null
          attachment_url?: string | null
          created_at?: string
          creator_id: string
          difficulty_hint?: number | null
          extract_content?: string | null
          extract_description?: string | null
          extract_format?: string | null
          extract_instructions?: string | null
          extract_subscription_details?: string | null
          extract_subscription_needed?: boolean | null
          extract_time_minutes?: number | null
          extract_title?: string | null
          extract_url?: string | null
          has_extract?: boolean | null
          hint_images?: Json | null
          hints?: Json
          id?: string
          model_answer: string
          notes_to_gpt?: string | null
          original_submission_id?: string | null
          parent_question_format?: string | null
          parent_question_id?: string | null
          parent_question_text?: string | null
          part_number?: number | null
          question_format?: string | null
          question_images?: string[] | null
          question_text: string
          shared_text_sections?: Json | null
          status?: string
          submission_group_id?: string | null
          title: string
          topic_id: string
        }
        Update: {
          admin_comment?: string | null
          answer_format?: string | null
          answer_images?: string[] | null
          attachment_url?: string | null
          created_at?: string
          creator_id?: string
          difficulty_hint?: number | null
          extract_content?: string | null
          extract_description?: string | null
          extract_format?: string | null
          extract_instructions?: string | null
          extract_subscription_details?: string | null
          extract_subscription_needed?: boolean | null
          extract_time_minutes?: number | null
          extract_title?: string | null
          extract_url?: string | null
          has_extract?: boolean | null
          hint_images?: Json | null
          hints?: Json
          id?: string
          model_answer?: string
          notes_to_gpt?: string | null
          original_submission_id?: string | null
          parent_question_format?: string | null
          parent_question_id?: string | null
          parent_question_text?: string | null
          part_number?: number | null
          question_format?: string | null
          question_images?: string[] | null
          question_text?: string
          shared_text_sections?: Json | null
          status?: string
          submission_group_id?: string | null
          title?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "creator_submissions_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "creator_submissions_original_submission_id_fkey"
            columns: ["original_submission_id"]
            isOneToOne: false
            referencedRelation: "creator_submissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "creator_submissions_parent_question_id_fkey"
            columns: ["parent_question_id"]
            isOneToOne: false
            referencedRelation: "question_feedback_summary"
            referencedColumns: ["question_id"]
          },
          {
            foreignKeyName: "creator_submissions_parent_question_id_fkey"
            columns: ["parent_question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "creator_submissions_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      demo_questions: {
        Row: {
          created_at: string
          question_id: string
        }
        Insert: {
          created_at?: string
          question_id: string
        }
        Update: {
          created_at?: string
          question_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "demo_questions_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: true
            referencedRelation: "question_feedback_summary"
            referencedColumns: ["question_id"]
          },
          {
            foreignKeyName: "demo_questions_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: true
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
        ]
      }
      discussion_reply_reads: {
        Row: {
          id: string
          read_at: string
          reply_id: string
          user_id: string
        }
        Insert: {
          id?: string
          read_at?: string
          reply_id: string
          user_id: string
        }
        Update: {
          id?: string
          read_at?: string
          reply_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "discussion_reply_reads_reply_id_fkey"
            columns: ["reply_id"]
            isOneToOne: false
            referencedRelation: "question_discussions"
            referencedColumns: ["id"]
          },
        ]
      }
      homework_assignments: {
        Row: {
          available_from: string
          course_id: string
          created_at: string
          created_by: string | null
          description: string | null
          due_date: string | null
          id: string
          is_active: boolean
          slug: string | null
          title: string
        }
        Insert: {
          available_from?: string
          course_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          is_active?: boolean
          slug?: string | null
          title: string
        }
        Update: {
          available_from?: string
          course_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          is_active?: boolean
          slug?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "homework_assignments_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_assignments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      homework_questions: {
        Row: {
          display_order: number
          homework_id: string
          id: string
          question_id: string
        }
        Insert: {
          display_order?: number
          homework_id: string
          id?: string
          question_id: string
        }
        Update: {
          display_order?: number
          homework_id?: string
          id?: string
          question_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "homework_questions_homework_id_fkey"
            columns: ["homework_id"]
            isOneToOne: false
            referencedRelation: "homework_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_questions_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "question_feedback_summary"
            referencedColumns: ["question_id"]
          },
          {
            foreignKeyName: "homework_questions_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
        ]
      }
      homework_submissions: {
        Row: {
          attempt_id: string | null
          created_at: string
          homework_id: string
          id: string
          is_late: boolean
          question_id: string
          submitted_at: string | null
          user_id: string
        }
        Insert: {
          attempt_id?: string | null
          created_at?: string
          homework_id: string
          id?: string
          is_late?: boolean
          question_id: string
          submitted_at?: string | null
          user_id: string
        }
        Update: {
          attempt_id?: string | null
          created_at?: string
          homework_id?: string
          id?: string
          is_late?: boolean
          question_id?: string
          submitted_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "homework_submissions_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_submissions_homework_id_fkey"
            columns: ["homework_id"]
            isOneToOne: false
            referencedRelation: "homework_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_submissions_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "question_feedback_summary"
            referencedColumns: ["question_id"]
          },
          {
            foreignKeyName: "homework_submissions_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_submissions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      login_events: {
        Row: {
          created_at: string
          device_info: string | null
          email: string
          event_type: string
          failure_reason: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          success: boolean
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string
          device_info?: string | null
          email: string
          event_type: string
          failure_reason?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          success?: boolean
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          device_info?: string | null
          email?: string
          event_type?: string
          failure_reason?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          success?: boolean
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      openai_api_usage: {
        Row: {
          completion_tokens: number
          created_at: string
          endpoint: string
          estimated_cost_usd: number
          id: string
          model: string
          prompt_tokens: number
          question_id: string | null
          total_tokens: number
          use_case: string | null
          user_id: string | null
        }
        Insert: {
          completion_tokens: number
          created_at?: string
          endpoint?: string
          estimated_cost_usd: number
          id?: string
          model: string
          prompt_tokens: number
          question_id?: string | null
          total_tokens: number
          use_case?: string | null
          user_id?: string | null
        }
        Update: {
          completion_tokens?: number
          created_at?: string
          endpoint?: string
          estimated_cost_usd?: number
          id?: string
          model?: string
          prompt_tokens?: number
          question_id?: string | null
          total_tokens?: number
          use_case?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "openai_api_usage_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "question_feedback_summary"
            referencedColumns: ["question_id"]
          },
          {
            foreignKeyName: "openai_api_usage_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
        ]
      }
      photo_uploads: {
        Row: {
          attempt_id: string | null
          created_at: string
          id: string
          image_url: string
          question_id: string
        }
        Insert: {
          attempt_id?: string | null
          created_at?: string
          id?: string
          image_url: string
          question_id: string
        }
        Update: {
          attempt_id?: string | null
          created_at?: string
          id?: string
          image_url?: string
          question_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "photo_uploads_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "photo_uploads_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "question_feedback_summary"
            referencedColumns: ["question_id"]
          },
          {
            foreignKeyName: "photo_uploads_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_ai_settings: {
        Row: {
          created_at: string
          id: string
          openai_realtime_model: string
          scope_id: string | null
          scope_type: string
          text_provider: string
          updated_at: string
          voice_provider: string
          xai_realtime_model: string
        }
        Insert: {
          created_at?: string
          id?: string
          openai_realtime_model?: string
          scope_id?: string | null
          scope_type?: string
          text_provider?: string
          updated_at?: string
          voice_provider?: string
          xai_realtime_model?: string
        }
        Update: {
          created_at?: string
          id?: string
          openai_realtime_model?: string
          scope_id?: string | null
          scope_type?: string
          text_provider?: string
          updated_at?: string
          voice_provider?: string
          xai_realtime_model?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          contribution_dialog_seen_at: string | null
          created_at: string
          email: string
          id: string
          name: string
          onboarding_completed: boolean
          requested_role: string | null
          role: Database["public"]["Enums"]["app_role"]
          signup_source: string
          terms_accepted: boolean
          terms_accepted_at: string | null
        }
        Insert: {
          contribution_dialog_seen_at?: string | null
          created_at?: string
          email: string
          id: string
          name: string
          onboarding_completed?: boolean
          requested_role?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          signup_source?: string
          terms_accepted?: boolean
          terms_accepted_at?: string | null
        }
        Update: {
          contribution_dialog_seen_at?: string | null
          created_at?: string
          email?: string
          id?: string
          name?: string
          onboarding_completed?: boolean
          requested_role?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          signup_source?: string
          terms_accepted?: boolean
          terms_accepted_at?: string | null
        }
        Relationships: []
      }
      question_discussion_reads: {
        Row: {
          discussion_id: string
          id: string
          read_at: string
          reader_id: string
        }
        Insert: {
          discussion_id: string
          id?: string
          read_at?: string
          reader_id: string
        }
        Update: {
          discussion_id?: string
          id?: string
          read_at?: string
          reader_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "question_discussion_reads_discussion_id_fkey"
            columns: ["discussion_id"]
            isOneToOne: false
            referencedRelation: "question_discussions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "question_discussion_reads_reader_id_fkey"
            columns: ["reader_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      question_discussions: {
        Row: {
          comment_text: string
          created_at: string
          id: string
          is_anonymous: boolean
          parent_comment_id: string | null
          question_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          comment_text: string
          created_at?: string
          id?: string
          is_anonymous?: boolean
          parent_comment_id?: string | null
          question_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          comment_text?: string
          created_at?: string
          id?: string
          is_anonymous?: boolean
          parent_comment_id?: string | null
          question_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "question_discussions_parent_comment_id_fkey"
            columns: ["parent_comment_id"]
            isOneToOne: false
            referencedRelation: "question_discussions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "question_discussions_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "question_feedback_summary"
            referencedColumns: ["question_id"]
          },
          {
            foreignKeyName: "question_discussions_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "question_discussions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      question_reports: {
        Row: {
          admin_notes: string | null
          created_at: string
          id: string
          issue_description: string
          question_id: string
          resolved_at: string | null
          status: string
          user_id: string | null
        }
        Insert: {
          admin_notes?: string | null
          created_at?: string
          id?: string
          issue_description: string
          question_id: string
          resolved_at?: string | null
          status?: string
          user_id?: string | null
        }
        Update: {
          admin_notes?: string | null
          created_at?: string
          id?: string
          issue_description?: string
          question_id?: string
          resolved_at?: string | null
          status?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "question_reports_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "question_feedback_summary"
            referencedColumns: ["question_id"]
          },
          {
            foreignKeyName: "question_reports_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "question_reports_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      question_syllabus_map: {
        Row: {
          coverage_type:
            | Database["public"]["Enums"]["syllabus_coverage_type"]
            | null
          created_at: string
          question_id: string
          syllabus_item_id: string
          weight: number
        }
        Insert: {
          coverage_type?:
            | Database["public"]["Enums"]["syllabus_coverage_type"]
            | null
          created_at?: string
          question_id: string
          syllabus_item_id: string
          weight?: number
        }
        Update: {
          coverage_type?:
            | Database["public"]["Enums"]["syllabus_coverage_type"]
            | null
          created_at?: string
          question_id?: string
          syllabus_item_id?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "question_syllabus_map_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "question_feedback_summary"
            referencedColumns: ["question_id"]
          },
          {
            foreignKeyName: "question_syllabus_map_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "question_syllabus_map_syllabus_item_id_fkey"
            columns: ["syllabus_item_id"]
            isOneToOne: false
            referencedRelation: "syllabus_items"
            referencedColumns: ["id"]
          },
        ]
      }
      questions: {
        Row: {
          answer_format: string | null
          answer_images: string[] | null
          created_at: string
          creator_id: string | null
          difficulty_hint: number | null
          extract_content: string | null
          extract_description: string | null
          extract_format: string | null
          extract_instructions: string | null
          extract_subscription_details: string | null
          extract_subscription_needed: boolean | null
          extract_time_minutes: number | null
          extract_title: string | null
          extract_url: string | null
          has_extract: boolean | null
          hint_images: Json | null
          hints: Json
          id: string
          is_free_preview: boolean | null
          model_answer: string
          notes_to_gpt: string | null
          parent_question_format: string | null
          parent_question_id: string | null
          parent_question_text: string | null
          part_number: number | null
          question_format: string | null
          question_images: string[] | null
          question_text: string
          shared_text_sections: Json | null
          slug: string | null
          status: string
          title: string
          topic_id: string
        }
        Insert: {
          answer_format?: string | null
          answer_images?: string[] | null
          created_at?: string
          creator_id?: string | null
          difficulty_hint?: number | null
          extract_content?: string | null
          extract_description?: string | null
          extract_format?: string | null
          extract_instructions?: string | null
          extract_subscription_details?: string | null
          extract_subscription_needed?: boolean | null
          extract_time_minutes?: number | null
          extract_title?: string | null
          extract_url?: string | null
          has_extract?: boolean | null
          hint_images?: Json | null
          hints?: Json
          id?: string
          is_free_preview?: boolean | null
          model_answer: string
          notes_to_gpt?: string | null
          parent_question_format?: string | null
          parent_question_id?: string | null
          parent_question_text?: string | null
          part_number?: number | null
          question_format?: string | null
          question_images?: string[] | null
          question_text: string
          shared_text_sections?: Json | null
          slug?: string | null
          status?: string
          title: string
          topic_id: string
        }
        Update: {
          answer_format?: string | null
          answer_images?: string[] | null
          created_at?: string
          creator_id?: string | null
          difficulty_hint?: number | null
          extract_content?: string | null
          extract_description?: string | null
          extract_format?: string | null
          extract_instructions?: string | null
          extract_subscription_details?: string | null
          extract_subscription_needed?: boolean | null
          extract_time_minutes?: number | null
          extract_title?: string | null
          extract_url?: string | null
          has_extract?: boolean | null
          hint_images?: Json | null
          hints?: Json
          id?: string
          is_free_preview?: boolean | null
          model_answer?: string
          notes_to_gpt?: string | null
          parent_question_format?: string | null
          parent_question_id?: string | null
          parent_question_text?: string | null
          part_number?: number | null
          question_format?: string | null
          question_images?: string[] | null
          question_text?: string
          shared_text_sections?: Json | null
          slug?: string | null
          status?: string
          title?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "questions_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "questions_parent_question_id_fkey"
            columns: ["parent_question_id"]
            isOneToOne: false
            referencedRelation: "question_feedback_summary"
            referencedColumns: ["question_id"]
          },
          {
            foreignKeyName: "questions_parent_question_id_fkey"
            columns: ["parent_question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "questions_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      questions_backup: {
        Row: {
          answer_format: string | null
          answer_images: string[] | null
          backed_up_at: string
          created_at: string
          creator_id: string | null
          difficulty_hint: number | null
          extract_content: string | null
          extract_description: string | null
          extract_format: string | null
          extract_instructions: string | null
          extract_subscription_details: string | null
          extract_subscription_needed: boolean | null
          extract_time_minutes: number | null
          extract_title: string | null
          extract_url: string | null
          has_extract: boolean | null
          hint_images: Json | null
          hints: Json
          id: string
          model_answer: string
          notes_to_gpt: string | null
          parent_question_format: string | null
          parent_question_id: string | null
          parent_question_text: string | null
          part_number: number | null
          question_format: string | null
          question_images: string[] | null
          question_text: string
          shared_text_sections: Json | null
          status: string
          title: string
          topic_id: string
        }
        Insert: {
          answer_format?: string | null
          answer_images?: string[] | null
          backed_up_at?: string
          created_at?: string
          creator_id?: string | null
          difficulty_hint?: number | null
          extract_content?: string | null
          extract_description?: string | null
          extract_format?: string | null
          extract_instructions?: string | null
          extract_subscription_details?: string | null
          extract_subscription_needed?: boolean | null
          extract_time_minutes?: number | null
          extract_title?: string | null
          extract_url?: string | null
          has_extract?: boolean | null
          hint_images?: Json | null
          hints?: Json
          id: string
          model_answer: string
          notes_to_gpt?: string | null
          parent_question_format?: string | null
          parent_question_id?: string | null
          parent_question_text?: string | null
          part_number?: number | null
          question_format?: string | null
          question_images?: string[] | null
          question_text: string
          shared_text_sections?: Json | null
          status?: string
          title: string
          topic_id: string
        }
        Update: {
          answer_format?: string | null
          answer_images?: string[] | null
          backed_up_at?: string
          created_at?: string
          creator_id?: string | null
          difficulty_hint?: number | null
          extract_content?: string | null
          extract_description?: string | null
          extract_format?: string | null
          extract_instructions?: string | null
          extract_subscription_details?: string | null
          extract_subscription_needed?: boolean | null
          extract_time_minutes?: number | null
          extract_title?: string | null
          extract_url?: string | null
          has_extract?: boolean | null
          hint_images?: Json | null
          hints?: Json
          id?: string
          model_answer?: string
          notes_to_gpt?: string | null
          parent_question_format?: string | null
          parent_question_id?: string | null
          parent_question_text?: string | null
          part_number?: number | null
          question_format?: string | null
          question_images?: string[] | null
          question_text?: string
          shared_text_sections?: Json | null
          status?: string
          title?: string
          topic_id?: string
        }
        Relationships: []
      }
      ratings: {
        Row: {
          admin_completed: boolean | null
          admin_priority: boolean | null
          ai_feedback: string | null
          ai_feedback_comments: string | null
          attempt_id: string
          confidence: number | null
          created_at: string
          difficulty: number | null
          experience_text: string | null
          id: string
          improvement_feedback: string | null
          question_quality: number | null
        }
        Insert: {
          admin_completed?: boolean | null
          admin_priority?: boolean | null
          ai_feedback?: string | null
          ai_feedback_comments?: string | null
          attempt_id: string
          confidence?: number | null
          created_at?: string
          difficulty?: number | null
          experience_text?: string | null
          id?: string
          improvement_feedback?: string | null
          question_quality?: number | null
        }
        Update: {
          admin_completed?: boolean | null
          admin_priority?: boolean | null
          ai_feedback?: string | null
          ai_feedback_comments?: string | null
          attempt_id?: string
          confidence?: number | null
          created_at?: string
          difficulty?: number | null
          experience_text?: string | null
          id?: string
          improvement_feedback?: string | null
          question_quality?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ratings_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: true
            referencedRelation: "attempts"
            referencedColumns: ["id"]
          },
        ]
      }
      settings: {
        Row: {
          created_at: string | null
          id: string
          key: string
          updated_at: string | null
          value: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          key: string
          updated_at?: string | null
          value: string
        }
        Update: {
          created_at?: string | null
          id?: string
          key?: string
          updated_at?: string | null
          value?: string
        }
        Relationships: []
      }
      student_feedback_replies: {
        Row: {
          created_at: string
          id: string
          parent_reply_id: string | null
          rating_id: string
          replied_by: string
          reply_text: string
        }
        Insert: {
          created_at?: string
          id?: string
          parent_reply_id?: string | null
          rating_id: string
          replied_by: string
          reply_text: string
        }
        Update: {
          created_at?: string
          id?: string
          parent_reply_id?: string | null
          rating_id?: string
          replied_by?: string
          reply_text?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_feedback_replies_parent_reply_id_fkey"
            columns: ["parent_reply_id"]
            isOneToOne: false
            referencedRelation: "student_feedback_replies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_feedback_replies_rating_id_fkey"
            columns: ["rating_id"]
            isOneToOne: false
            referencedRelation: "ratings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_feedback_replies_replied_by_fkey"
            columns: ["replied_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      student_feedback_reply_reads: {
        Row: {
          id: string
          read_at: string
          reply_id: string
          user_id: string
        }
        Insert: {
          id?: string
          read_at?: string
          reply_id: string
          user_id: string
        }
        Update: {
          id?: string
          read_at?: string
          reply_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_feedback_reply_reads_reply_id_fkey"
            columns: ["reply_id"]
            isOneToOne: false
            referencedRelation: "student_feedback_replies"
            referencedColumns: ["id"]
          },
        ]
      }
      student_survey_responses: {
        Row: {
          created_at: string
          id: string
          response: Json
          survey_key: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          response?: Json
          survey_key: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          response?: Json
          survey_key?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      subscription_events: {
        Row: {
          course_id: string | null
          created_at: string
          event_created_at: string | null
          event_type: string
          id: string
          source: string
          status: string | null
          stripe_event_id: string
          stripe_object_id: string | null
          user_id: string | null
        }
        Insert: {
          course_id?: string | null
          created_at?: string
          event_created_at?: string | null
          event_type: string
          id?: string
          source: string
          status?: string | null
          stripe_event_id: string
          stripe_object_id?: string | null
          user_id?: string | null
        }
        Update: {
          course_id?: string | null
          created_at?: string
          event_created_at?: string | null
          event_type?: string
          id?: string
          source?: string
          status?: string | null
          stripe_event_id?: string
          stripe_object_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subscription_events_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_plans: {
        Row: {
          billing_interval: string
          course_id: string | null
          created_at: string | null
          currency: string | null
          features: Json | null
          id: string
          is_active: boolean | null
          name: string
          price_cents: number
          stripe_price_id: string | null
          trial_days: number | null
          updated_at: string | null
        }
        Insert: {
          billing_interval: string
          course_id?: string | null
          created_at?: string | null
          currency?: string | null
          features?: Json | null
          id?: string
          is_active?: boolean | null
          name: string
          price_cents: number
          stripe_price_id?: string | null
          trial_days?: number | null
          updated_at?: string | null
        }
        Update: {
          billing_interval?: string
          course_id?: string | null
          created_at?: string | null
          currency?: string | null
          features?: Json | null
          id?: string
          is_active?: boolean | null
          name?: string
          price_cents?: number
          stripe_price_id?: string | null
          trial_days?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subscription_plans_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      syllabus_items: {
        Row: {
          course_id: string
          created_at: string
          description: string
          difficulty: Database["public"]["Enums"]["syllabus_difficulty"] | null
          id: string
          is_active: boolean
          order_index: number
          section_id: string | null
          title: string
          updated_at: string
          why_important: string
        }
        Insert: {
          course_id: string
          created_at?: string
          description: string
          difficulty?: Database["public"]["Enums"]["syllabus_difficulty"] | null
          id?: string
          is_active?: boolean
          order_index?: number
          section_id?: string | null
          title: string
          updated_at?: string
          why_important: string
        }
        Update: {
          course_id?: string
          created_at?: string
          description?: string
          difficulty?: Database["public"]["Enums"]["syllabus_difficulty"] | null
          id?: string
          is_active?: boolean
          order_index?: number
          section_id?: string | null
          title?: string
          updated_at?: string
          why_important?: string
        }
        Relationships: [
          {
            foreignKeyName: "syllabus_items_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "syllabus_items_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "syllabus_sections"
            referencedColumns: ["id"]
          },
        ]
      }
      syllabus_sections: {
        Row: {
          course_id: string
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          order_index: number
          title: string
          updated_at: string
        }
        Insert: {
          course_id: string
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          order_index?: number
          title: string
          updated_at?: string
        }
        Update: {
          course_id?: string
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          order_index?: number
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "syllabus_sections_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_documents: {
        Row: {
          content: string
          content_format: string
          created_at: string
          display_order: number
          id: string
          requires_subscription: boolean
          slug: string | null
          title: string
          topic_id: string
          updated_at: string
        }
        Insert: {
          content: string
          content_format?: string
          created_at?: string
          display_order?: number
          id?: string
          requires_subscription?: boolean
          slug?: string | null
          title: string
          topic_id: string
          updated_at?: string
        }
        Update: {
          content?: string
          content_format?: string
          created_at?: string
          display_order?: number
          id?: string
          requires_subscription?: boolean
          slug?: string | null
          title?: string
          topic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "topic_documents_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      topics: {
        Row: {
          course_id: string | null
          created_at: string
          display_order: number | null
          feedback_topic_prompt: string | null
          guide_text: string | null
          id: string
          is_active: boolean
          name: string
          slug: string | null
          termination_topic_prompt: string | null
          topic_prompt: string | null
        }
        Insert: {
          course_id?: string | null
          created_at?: string
          display_order?: number | null
          feedback_topic_prompt?: string | null
          guide_text?: string | null
          id?: string
          is_active?: boolean
          name: string
          slug?: string | null
          termination_topic_prompt?: string | null
          topic_prompt?: string | null
        }
        Update: {
          course_id?: string | null
          created_at?: string
          display_order?: number | null
          feedback_topic_prompt?: string | null
          guide_text?: string | null
          id?: string
          is_active?: boolean
          name?: string
          slug?: string | null
          termination_topic_prompt?: string | null
          topic_prompt?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "topics_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      upload_tokens: {
        Row: {
          attempt_id: string | null
          created_at: string
          expires_at: string
          id: string
          question_id: string
          token: string
          user_id: string | null
        }
        Insert: {
          attempt_id?: string | null
          created_at?: string
          expires_at: string
          id?: string
          question_id: string
          token: string
          user_id?: string | null
        }
        Update: {
          attempt_id?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          question_id?: string
          token?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "upload_tokens_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "upload_tokens_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "question_feedback_summary"
            referencedColumns: ["question_id"]
          },
          {
            foreignKeyName: "upload_tokens_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
        ]
      }
      user_feedback: {
        Row: {
          admin_notes: string | null
          created_at: string
          description: string
          feedback_type: string
          id: string
          status: string
          title: string
          updated_at: string
          user_email: string | null
          user_id: string | null
        }
        Insert: {
          admin_notes?: string | null
          created_at?: string
          description: string
          feedback_type?: string
          id?: string
          status?: string
          title: string
          updated_at?: string
          user_email?: string | null
          user_id?: string | null
        }
        Update: {
          admin_notes?: string | null
          created_at?: string
          description?: string
          feedback_type?: string
          id?: string
          status?: string
          title?: string
          updated_at?: string
          user_email?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      user_feedback_replies: {
        Row: {
          created_at: string
          feedback_id: string
          id: string
          parent_reply_id: string | null
          replied_by: string
          reply_text: string
        }
        Insert: {
          created_at?: string
          feedback_id: string
          id?: string
          parent_reply_id?: string | null
          replied_by: string
          reply_text: string
        }
        Update: {
          created_at?: string
          feedback_id?: string
          id?: string
          parent_reply_id?: string | null
          replied_by?: string
          reply_text?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_feedback_replies_feedback_id_fkey"
            columns: ["feedback_id"]
            isOneToOne: false
            referencedRelation: "user_feedback"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_feedback_replies_parent_reply_id_fkey"
            columns: ["parent_reply_id"]
            isOneToOne: false
            referencedRelation: "user_feedback_replies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_feedback_replies_replied_by_fkey"
            columns: ["replied_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_feedback_reply_reads: {
        Row: {
          id: string
          read_at: string
          reply_id: string
          user_id: string
        }
        Insert: {
          id?: string
          read_at?: string
          reply_id: string
          user_id: string
        }
        Update: {
          id?: string
          read_at?: string
          reply_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_feedback_reply_reads_reply_id_fkey"
            columns: ["reply_id"]
            isOneToOne: false
            referencedRelation: "user_feedback_replies"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string | null
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_sessions: {
        Row: {
          created_at: string
          device_info: string | null
          expires_at: string
          id: string
          invalidated_at: string | null
          invalidated_reason: string | null
          ip_address: string | null
          is_active: boolean
          last_active_at: string
          session_token: string
          user_id: string
        }
        Insert: {
          created_at?: string
          device_info?: string | null
          expires_at: string
          id?: string
          invalidated_at?: string | null
          invalidated_reason?: string | null
          ip_address?: string | null
          is_active?: boolean
          last_active_at?: string
          session_token: string
          user_id: string
        }
        Update: {
          created_at?: string
          device_info?: string | null
          expires_at?: string
          id?: string
          invalidated_at?: string | null
          invalidated_reason?: string | null
          ip_address?: string | null
          is_active?: boolean
          last_active_at?: string
          session_token?: string
          user_id?: string
        }
        Relationships: []
      }
      user_subscriptions: {
        Row: {
          billing_interval: string | null
          cancel_at_period_end: boolean | null
          course_id: string
          created_at: string | null
          current_period_end: string | null
          current_period_start: string | null
          id: string
          plan_id: string | null
          price_cents: number | null
          status: string
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          updated_at: string | null
          user_id: string
        }
        Insert: {
          billing_interval?: string | null
          cancel_at_period_end?: boolean | null
          course_id: string
          created_at?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          plan_id?: string | null
          price_cents?: number | null
          status: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          billing_interval?: string | null
          cancel_at_period_end?: boolean | null
          course_id?: string
          created_at?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          plan_id?: string | null
          price_cents?: number | null
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_subscriptions_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      user_syllabus_events: {
        Row: {
          course_id: string
          created_at: string
          delta: number
          id: string
          new_mastery_score: number
          question_attempt_id: string | null
          syllabus_item_id: string
          user_id: string
        }
        Insert: {
          course_id: string
          created_at?: string
          delta: number
          id?: string
          new_mastery_score: number
          question_attempt_id?: string | null
          syllabus_item_id: string
          user_id: string
        }
        Update: {
          course_id?: string
          created_at?: string
          delta?: number
          id?: string
          new_mastery_score?: number
          question_attempt_id?: string | null
          syllabus_item_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_syllabus_events_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_syllabus_events_question_attempt_id_fkey"
            columns: ["question_attempt_id"]
            isOneToOne: false
            referencedRelation: "attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_syllabus_events_syllabus_item_id_fkey"
            columns: ["syllabus_item_id"]
            isOneToOne: false
            referencedRelation: "syllabus_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_syllabus_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_syllabus_mastery: {
        Row: {
          attempt_count: number
          confidence_score: number | null
          course_id: string
          last_attempt_at: string | null
          mastery_score: number
          status: Database["public"]["Enums"]["mastery_status"]
          syllabus_item_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          attempt_count?: number
          confidence_score?: number | null
          course_id: string
          last_attempt_at?: string | null
          mastery_score?: number
          status?: Database["public"]["Enums"]["mastery_status"]
          syllabus_item_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          attempt_count?: number
          confidence_score?: number | null
          course_id?: string
          last_attempt_at?: string | null
          mastery_score?: number
          status?: Database["public"]["Enums"]["mastery_status"]
          syllabus_item_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_syllabus_mastery_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_syllabus_mastery_syllabus_item_id_fkey"
            columns: ["syllabus_item_id"]
            isOneToOne: false
            referencedRelation: "syllabus_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_syllabus_mastery_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      question_feedback_summary: {
        Row: {
          avg_confidence: number | null
          avg_difficulty: number | null
          avg_duration_seconds: number | null
          avg_quality: number | null
          creator_id: string | null
          improvement_suggestions: string[] | null
          question_id: string | null
          student_experiences: string[] | null
          title: string | null
          total_ratings: number | null
        }
        Relationships: [
          {
            foreignKeyName: "questions_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      admin_grant_breakdown: {
        Args: { p_cohort?: string; p_dim: string }
        Returns: {
          activated_students: number
          active_students: number
          completed_attempts: number
          dim_value: string
          paid_students: number
          practice_minutes: number
          students: number
        }[]
      }
      admin_grant_improvement: {
        Args: never
        Returns: {
          metric: string
          min_scored: number
          tier: string
          value: number
        }[]
      }
      admin_grant_quotes: {
        Args: never
        Returns: {
          comment: string
          month: string
          outcome: string
        }[]
      }
      admin_grant_retention: {
        Args: { p_cohort?: string }
        Returns: {
          col_label: string
          row_label: string
          section: string
          value: number
        }[]
      }
      admin_grant_summary: {
        Args: { p_cohort?: string; p_from?: string; p_to?: string }
        Returns: {
          cohort: string
          metric: string
          value: number
        }[]
      }
      admin_grant_surveys: {
        Args: never
        Returns: {
          metric: string
          survey: string
          value: number
        }[]
      }
      admin_grant_timeseries: {
        Args: {
          p_cohort?: string
          p_from?: string
          p_grain?: string
          p_to?: string
        }
        Returns: {
          active_students: number
          completed_attempts: number
          engaged_attempts: number
          period_start: string
          practice_minutes: number
          signups: number
        }[]
      }
      admin_set_course_meta: {
        Args: { p_course_id: string; p_subject: string; p_university: string }
        Returns: undefined
      }
      admin_set_excluded_user: {
        Args: { p_excluded: boolean; p_reason?: string; p_user_id: string }
        Returns: undefined
      }
      can_access_student_feedback: {
        Args: { p_rating_id: string; p_user_id: string }
        Returns: boolean
      }
      can_edit_course_content: {
        Args: { p_course_id: string; p_user_id: string }
        Returns: boolean
      }
      can_manage_course: {
        Args: { p_course_id: string; p_user_id: string }
        Returns: boolean
      }
      can_reply_to_student_feedback_reply: {
        Args: { _parent_reply_id: string; _user_id: string }
        Returns: boolean
      }
      can_reply_to_user_feedback_reply: {
        Args: { _parent_reply_id: string; _user_id: string }
        Returns: boolean
      }
      can_start_question: { Args: { p_question_id: string }; Returns: boolean }
      can_view_paid_question: {
        Args: { p_question_id: string; p_topic_id: string }
        Returns: boolean
      }
      check_rate_limit: {
        Args: {
          p_action: string
          p_email: string
          p_max_attempts: number
          p_window_minutes: number
        }
        Returns: boolean
      }
      cleanup_expired_otp_codes: { Args: never; Returns: undefined }
      get_admin_user_rating_stats: {
        Args: never
        Returns: {
          avg_confidence: number
          avg_difficulty: number
          avg_quality: number
          questions_reviewed: number
          user_id: string
        }[]
      }
      get_available_questions: {
        Args: { p_topic_ids: string[] }
        Returns: {
          id: string
          is_free_preview: boolean
          title: string
          topic_id: string
        }[]
      }
      get_course_question_counts: {
        Args: { p_course_id: string }
        Returns: {
          completed_free_questions: number
          completed_questions: number
          free_questions: number
          topic_id: string
          total_questions: number
        }[]
      }
      get_course_role: {
        Args: { p_course_id: string; p_user_id: string }
        Returns: Database["public"]["Enums"]["course_role"]
      }
      get_creator_rating_stats: {
        Args: never
        Returns: {
          avg_confidence: number
          avg_difficulty: number
          avg_quality: number
          total_attempts: number
        }[]
      }
      get_demo_question: {
        Args: { p_question_id: string }
        Returns: {
          answer_format: string
          difficulty_hint: number
          hint_images: Json
          hints: Json
          id: string
          model_answer: string
          question_format: string
          question_text: string
          title: string
        }[]
      }
      get_my_quick_stats: {
        Args: never
        Returns: {
          avg_confidence: number
          questions_this_week: number
          total_attempts: number
          total_time_minutes: number
        }[]
      }
      get_my_survey_prompts: {
        Args: never
        Returns: {
          survey_key: string
        }[]
      }
      get_public_questions: {
        Args: { p_topic_id?: string }
        Returns: {
          answer_format: string
          answer_images: string[]
          created_at: string
          extract_content: string
          extract_description: string
          extract_format: string
          extract_instructions: string
          extract_subscription_details: string
          extract_subscription_needed: boolean
          extract_time_minutes: number
          extract_title: string
          extract_url: string
          has_extract: boolean
          hint_images: Json
          hints: Json
          id: string
          is_free_preview: boolean
          model_answer: string
          parent_question_format: string
          parent_question_id: string
          parent_question_text: string
          part_number: number
          question_format: string
          question_images: string[]
          question_text: string
          shared_text_sections: Json
          status: string
          title: string
          topic_id: string
        }[]
      }
      get_question_feedback_summary: {
        Args: never
        Returns: {
          avg_confidence: number
          avg_difficulty: number
          avg_duration_seconds: number
          avg_quality: number
          creator_id: string
          improvement_suggestions: string[]
          question_id: string
          student_experiences: string[]
          title: string
          total_ratings: number
        }[]
      }
      get_topic_confidence: {
        Args: { p_topic_ids: string[] }
        Returns: {
          avg_confidence: number
          topic_id: string
        }[]
      }
      grant_backfill_candidates: {
        Args: { p_rubric_version: string }
        Returns: {
          already_scored: boolean
          attempt_id: string
          question_id: string
          student_words: number
          tier: string
          user_id: string
        }[]
      }
      has_course_access: {
        Args: { p_course_id: string; p_user_id: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin: { Args: { user_id: string }; Returns: boolean }
      is_course_admin: {
        Args: { p_course_id: string; p_user_id: string }
        Returns: boolean
      }
      is_course_creator: {
        Args: { p_course_id: string; p_user_id: string }
        Returns: boolean
      }
      is_course_member: {
        Args: { p_course_id: string; p_user_id: string }
        Returns: boolean
      }
      is_course_student: {
        Args: { p_course_id: string; p_user_id: string }
        Returns: boolean
      }
      is_creator: { Args: { user_id: string }; Returns: boolean }
      purge_stale_personal_data: { Args: never; Returns: Json }
      reserved_slug: { Args: { level: string; slug: string }; Returns: boolean }
      resolve_route: {
        Args: {
          p_attempt?: string
          p_course?: string
          p_doc?: string
          p_homework?: string
          p_question?: string
          p_topic?: string
        }
        Returns: Json
      }
      slugify: { Args: { value: string }; Returns: string }
      survey_check_enum: {
        Args: { p_allowed: string[]; p_key: string; p_response: Json }
        Returns: undefined
      }
      survey_check_keys: {
        Args: { p_allowed: string[]; p_response: Json }
        Returns: undefined
      }
      survey_check_scale: {
        Args: { p_key: string; p_response: Json }
        Returns: undefined
      }
    }
    Enums: {
      about_block_color_theme:
        | "pastel_blue"
        | "pastel_green"
        | "pastel_purple"
        | "pastel_yellow"
        | "pastel_pink"
        | "neutral_grey"
      app_role: "student" | "creator" | "admin"
      course_role: "student" | "creator" | "course_admin"
      mastery_status: "not_started" | "learning" | "secure" | "needs_review"
      syllabus_coverage_type: "introduces" | "practises" | "tests"
      syllabus_difficulty: "intro" | "core" | "stretch"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      about_block_color_theme: [
        "pastel_blue",
        "pastel_green",
        "pastel_purple",
        "pastel_yellow",
        "pastel_pink",
        "neutral_grey",
      ],
      app_role: ["student", "creator", "admin"],
      course_role: ["student", "creator", "course_admin"],
      mastery_status: ["not_started", "learning", "secure", "needs_review"],
      syllabus_coverage_type: ["introduces", "practises", "tests"],
      syllabus_difficulty: ["intro", "core", "stretch"],
    },
  },
} as const
