// Hand-maintained to match supabase/migrations/*.sql.
// When the Supabase CLI is linked, regenerate with:
//   npx supabase gen types typescript --project-id <ref> > src/types/database.ts

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

// ---------- enums ----------
export type UserRole = "junior" | "mentor" | "admin";
export type MemberTier = "paid" | "free";
export type ProfileStatus = "pending" | "active" | "paused" | "rejected" | "left";
export type SubscriptionPlan = "monthly" | "annual";
export type SubscriptionStatus = "trialing" | "active" | "past_due" | "canceled";
export type PaymentStatus = "succeeded" | "failed" | "refunded";
export type MentorAvailability = "available" | "busy" | "away";
export type FieldType = "text" | "select" | "multiselect" | "number" | "bool" | "tags";
export type QuestionScope = "junior" | "mentor" | "all";
export type TaxonomyKind = "tech" | "project_category" | "region" | "specialization" | "list";
export type PostKind = "feed" | "forum";
export type PostIntent = "consult" | "knowledge" | "success";
export type PostStatus = "visible" | "removed";
export type ReactionKind = "like" | "save";
export type ReportTarget = "post" | "comment";
export type ReportStatus = "open" | "reviewed" | "dismissed";
// Phase 2
export type JobSource = "ours" | "open";
export type JobStatus = "open" | "closed";
export type EmploymentType = "full" | "part" | "student" | "freelance";
export type ApplicationStatus =
  | "draft"
  | "submitted"
  | "in_review"
  | "accepted"
  | "rejected"
  | "sent"
  | "interview"
  | "exam"
  | "hired"
  | "declined"
  | "waitlisted";
export type EnrollmentStatus = "active" | "completed" | "returned";
export type SessionStatus = "scheduled" | "live" | "done";
// Phase 3
export type CvSource = "ai" | "mentor";
export type InterviewAgent = "hr" | "tech" | "friendly";
export type InterviewDifficulty = "basic" | "standard" | "hard";
export type InterviewStatus = "live" | "done";
export type TurnRole = "agent" | "candidate";
// Phase 4
export type CvLanguage = "he" | "en" | "job";
export type ContentOwner = "course" | "session";
export type LinkKind = "video" | "materials";
export type ShareStatus = "pending" | "shared" | "revoked";
// Jobs CRM
export type JobKind = "immediate" | "practicum_placement" | "practicum_percent" | "practicum_free" | "other";
export type JobPipelineStatus = "draft" | "published" | "candidates_sent" | "interviews" | "hired" | "hired_direct" | "closed_no_hire";
/** How a required job question is answered - like Google Forms field types. */
export type QuestionAnswerType = "paragraph" | "number" | "select" | "multiselect" | "file";
/** זירת הפרויקטים (9/12): the project questions take every answer type except a document. */
export type FreelanceAnswerType = "paragraph" | "number" | "select" | "multiselect";
export type FreelanceEngagement = "one_time" | "partner";
export type FreelanceProjectStatus = "draft" | "open" | "interviews" | "chosen" | "closed";
export type FreelanceApplicationStatus = "submitted" | "interview" | "chosen" | "declined";
export type BusinessLeadStatus = "new" | "contacted" | "meeting" | "proposal" | "won" | "lost";
/** web = the public form on /business; the rest = typed in by the team (a manual lead, 29/12) */
export type BusinessLeadChannel = "web" | "phone" | "email" | "whatsapp" | "other";
export type ClientCrmStatus = "initial_call" | "materials_sent" | "job_active" | "hired";

type Timestamps = { created_at: string; updated_at: string };

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string;
          first_name: string | null;
          last_name: string | null;
          avatar_initials: string | null;
          region: string | null;
          specialization: string | null;
          bio: string | null;
          links: Json;
          role: UserRole;
          member_tier: MemberTier;
          status: ProfileStatus;
          is_experienced: boolean;
          /** Deprecated - CRM data moved to member_crm (admin-only). */
          is_vip: boolean;
          internal_notes: string | null;
          profile_completed: boolean;
          digest_frequency: string; // 'daily' | 'unread' | 'off'
          /** Opt-out from the employer portal listing. */
          portal_listed: boolean;
          /** Team test/preview account: fully active for its owner, invisible
              to other members and to the employer portal. */
          is_hidden: boolean;
          /** Stamped when a mentor application was declined - the registry
              in ניהול מנטוריות lists these. */
          mentor_declined_at: string | null;
          found_job: boolean;
          hired_via_us: boolean;
          /** Presence heartbeat (16/10): when she was last active; null = never signed in since the column exists. */
          last_seen_at: string | null;
          /** She left the community (18/10): when, why, and the status to restore her to. */
          left_at: string | null;
          left_reason: string | null;
          left_from_status: string | null;
          hired_at: string | null;
          /** Mentors only: temporarily unavailable for new accompaniments. */
          mentor_available: boolean;
          /** Digest fairness stamp - the morning window serves oldest first. */
          digest_last_sent_at: string | null;
          /** May enter מערכת ניהול הייטקורס (/hightecourse) without the admin role (22/11) - a team flag, never self-set. */
          hc_access: boolean;
        } & Timestamps;
        Insert: {
          id: string;
          full_name?: string;
          first_name?: string | null;
          last_name?: string | null;
          avatar_initials?: string | null;
          region?: string | null;
          specialization?: string | null;
          bio?: string | null;
          links?: Json;
          role?: UserRole;
          member_tier?: MemberTier;
          status?: ProfileStatus;
          is_experienced?: boolean;
          is_vip?: boolean;
          internal_notes?: string | null;
          profile_completed?: boolean;
          digest_frequency?: string;
          portal_listed?: boolean;
          is_hidden?: boolean;
          mentor_declined_at?: string | null;
          found_job?: boolean;
          hired_via_us?: boolean;
          last_seen_at?: string | null;
          left_at?: string | null;
          left_reason?: string | null;
          left_from_status?: string | null;
          hired_at?: string | null;
          mentor_available?: boolean;
          digest_last_sent_at?: string | null;
          hc_access?: boolean;
        };
        Update: Partial<Database["public"]["Tables"]["profiles"]["Insert"]>;
        Relationships: [];
      };
      mentor_requests: {
        Row: {
          id: string;
          profile_id: string;
          reason: string;
          note: string | null;
          status: string; // 'open' | 'handled'
          kind: "general" | "employment";
          assigned_mentor_id: string | null;
          /** Stamped when the MENTOR accepts - only then the member sees her. */
          mentor_accepted_at: string | null;
          created_at: string;
          handled_at: string | null;
          /** Why a handled request was reopened (incl. "המנטורית סירבה"). */
          reopen_reason: string | null;
          reopened_at: string | null;
        };
        Insert: {
          id?: string;
          profile_id: string;
          reason: string;
          note?: string | null;
          status?: string;
          kind?: "general" | "employment";
          assigned_mentor_id?: string | null;
          mentor_accepted_at?: string | null;
          created_at?: string;
          handled_at?: string | null;
          reopen_reason?: string | null;
          reopened_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["mentor_requests"]["Insert"]>;
        Relationships: [];
      };
      mentor_admin_log: {
        Row: {
          id: string;
          mentor_id: string;
          action: string;
          reason: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          mentor_id: string;
          action: string;
          reason?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["mentor_admin_log"]["Insert"]>;
        Relationships: [];
      };
      /** Employer-portal clients - companies, not community members. */
      portal_clients: {
        Row: {
          id: string;
          company_name: string;
          company_number?: string | null;
          address?: string | null;
          /** Null until the client reaches "job_active" and portal access is assigned. */
          username: string | null;
          /** Encrypted (reversible) password - admin can re-read it. */
          password_enc: string | null;
          password_hash: string | null;
          password_salt: string | null;
          contact_name: string | null;
          contact_phone: string | null;
          contact_email: string | null;
          crm_status: ClientCrmStatus;
          /** May this client use the portal's free candidate search? */
          can_search: boolean;
          crm_notes: string | null;
          is_active: boolean;
          notes: string | null;
          created_at: string;
          last_login_at: string | null;
        };
        Insert: {
          id?: string;
          company_name: string;
          company_number?: string | null;
          address?: string | null;
          username?: string | null;
          password_enc?: string | null;
          password_hash?: string | null;
          password_salt?: string | null;
          contact_name?: string | null;
          contact_phone?: string | null;
          contact_email?: string | null;
          crm_status?: ClientCrmStatus;
          can_search?: boolean;
          crm_notes?: string | null;
          is_active?: boolean;
          notes?: string | null;
          created_at?: string;
          last_login_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["portal_clients"]["Insert"]>;
        Relationships: [];
      };
      /** Candidates an admin curated for a client's job (portal "My Jobs"). */
      job_candidates: {
        Row: {
          id: string;
          job_id: string;
          profile_id: string;
          /** Client asked to interview this candidate. */
          interview_marked: boolean;
          client_note: string | null;
          sent_at: string | null;
          created_at: string;
          created_by: string | null;
        };
        Insert: {
          id?: string;
          job_id: string;
          profile_id: string;
          interview_marked?: boolean;
          client_note?: string | null;
          sent_at?: string | null;
          created_at?: string;
          created_by?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["job_candidates"]["Insert"]>;
        Relationships: [];
      };
      /** The audience a targeted job was published to (by criteria or manual pick). */
      job_targets: {
        Row: {
          job_id: string;
          profile_id: string;
          source: "criteria" | "manual";
          emailed_at: string | null;
          email_failed_at: string | null;
          email_error: string | null;
          created_at: string;
        };
        Insert: {
          job_id: string;
          profile_id: string;
          source?: "criteria" | "manual";
          emailed_at?: string | null;
          email_failed_at?: string | null;
          email_error?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["job_targets"]["Insert"]>;
        Relationships: [];
      };
      /** Admin-defined application questions per job. */
      job_questions: {
        Row: {
          id: string;
          job_id: string;
          question: string;
          answer_type: QuestionAnswerType;
          options: Json | null;
          sort_order: number;
          required: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          job_id: string;
          question: string;
          answer_type?: QuestionAnswerType;
          options?: Json | null;
          sort_order?: number;
          required?: boolean;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["job_questions"]["Insert"]>;
        Relationships: [];
      };
      /** Women placed via Open Code before ever joining - banner-only names. */
      manual_hires: {
        Row: {
          id: string;
          full_name: string;
          hired_at: string;
          created_at: string;
          created_by: string | null;
          email: string | null;
          company: string | null;
          job_type: string | null;
          profile_id: string | null;
        };
        Insert: {
          id?: string;
          full_name: string;
          hired_at?: string;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          company?: string | null;
          job_type?: string | null;
          profile_id?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["manual_hires"]["Insert"]>;
        Relationships: [];
      };
      /** Central placements registry - community + external, with billing trail. */
      /** רכזת ↔ צוות chat + job recommendations (16/9). Service-role only. */
      coordinator_messages: {
        Row: {
          id: string;
          contact_id: string;
          sender: string;
          body: string;
          team_author_name: string | null;
          read_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          contact_id: string;
          sender: string;
          body: string;
          team_author_name?: string | null;
          read_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["coordinator_messages"]["Insert"]>;
        Relationships: [];
      };
      hires: {
        Row: {
          id: string;
          profile_id: string | null;
          full_name: string;
          email: string | null;
          company: string | null;
          job_type: string | null;
          source: string;
          status: string;
          amount: number | null;
          payer: string | null;
          payer_institution: string | null;
          seminary: string | null;
          hired_at: string;
          notes: string | null;
          client_id: string | null;
          job_id: string | null;
          show_in_banner: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          profile_id?: string | null;
          full_name: string;
          email?: string | null;
          company?: string | null;
          job_type?: string | null;
          source?: string;
          status?: string;
          amount?: number | null;
          payer?: string | null;
          payer_institution?: string | null;
          seminary?: string | null;
          hired_at?: string;
          notes?: string | null;
          client_id?: string | null;
          job_id?: string | null;
          show_in_banner?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["hires"]["Insert"]>;
        Relationships: [];
      };
      /** A client's people - the owner's sheet carries up to four per company. */
      client_contacts: {
        Row: {
          id: string;
          client_id: string;
          name: string;
          display_name: string | null;
          email: string | null;
          phone: string | null;
          sort_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          name: string;
          display_name?: string | null;
          email?: string | null;
          phone?: string | null;
          sort_order?: number;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["client_contacts"]["Insert"]>;
        Relationships: [];
      };
      /** Claude's nightly AI-experience read per application (admin-only). */
      application_assessments: {
        Row: {
          application_id: string;
          ai_domain: string | null;
          experience_context: string | null;
          company: string | null;
          depth: string | null;
          verdict: string | null;
          analyzed_at: string;
        };
        Insert: {
          application_id: string;
          ai_domain?: string | null;
          experience_context?: string | null;
          company?: string | null;
          depth?: string | null;
          verdict?: string | null;
          analyzed_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["application_assessments"]["Insert"]>;
        Relationships: [];
      };
      /** Why a submitted candidate did not continue, per (job, candidate). */
      submission_outcomes: {
        Row: {
          job_id: string;
          profile_id: string;
          note: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          job_id: string;
          profile_id: string;
          note?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["submission_outcomes"]["Insert"]>;
        Relationships: [];
      };
      /** The team's task list - manual entries and system-trigger routed ones. */
      /** יומן (2/12): the team's meetings - the Hebrew dates and holidays are computed, never stored. */
      admin_meetings: {
        Row: {
          id: string;
          title: string;
          starts_at: string;
          ends_at: string;
          all_day: boolean;
          address: string | null;
          with_whom: string | null;
          notes: string | null;
          link: string | null;
          summary: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          starts_at: string;
          ends_at: string;
          all_day?: boolean;
          address?: string | null;
          with_whom?: string | null;
          notes?: string | null;
          link?: string | null;
          summary?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["admin_meetings"]["Insert"]>;
        Relationships: [];
      };
      /** Map-provider answers (geocoding, driving times) behind the calendar's travel check. Service role only. */
      calendar_travel_cache: {
        Row: { key: string; value: Record<string, unknown>; fetched_at: string };
        Insert: { key: string; value: Record<string, unknown>; fetched_at?: string };
        Update: Partial<Database["public"]["Tables"]["calendar_travel_cache"]["Insert"]>;
        Relationships: [];
      };
      admin_tasks: {
        Row: {
          id: string;
          title: string;
          details: string | null;
          link: string | null;
          assignee_id: string | null;
          status: string;
          source: string;
          trigger_key: string | null;
          meeting_id: string | null;
          created_by: string | null;
          created_at: string;
          done_at: string | null;
          done_by: string | null;
        };
        Insert: {
          id?: string;
          title: string;
          details?: string | null;
          link?: string | null;
          assignee_id?: string | null;
          status?: string;
          source?: string;
          trigger_key?: string | null;
          meeting_id?: string | null;
          created_by?: string | null;
          created_at?: string;
          done_at?: string | null;
          done_by?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["admin_tasks"]["Insert"]>;
        Relationships: [];
      };
      /** Which system events open a task, and which team member always gets it. */
      task_rules: {
        Row: {
          key: string;
          label: string;
          assignee_id: string | null;
          enabled: boolean;
          updated_at: string;
        };
        Insert: {
          key: string;
          label: string;
          assignee_id?: string | null;
          enabled?: boolean;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["task_rules"]["Insert"]>;
        Relationships: [];
      };
      /** Candidates a portal client marked as favorites. */
      portal_favorites: {
        Row: { client_id: string; profile_id: string; created_at: string };
        Insert: { client_id: string; profile_id: string; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["portal_favorites"]["Insert"]>;
        Relationships: [];
      };
      /** Shared Google API keys used by the portal's smart search. */
      system_ai_keys: {
        Row: {
          id: string;
          label: string | null;
          key_cipher: string;
          key_last4: string | null;
          status: string;
          last_error: string | null;
          created_at: string;
          last_used_at: string | null;
        };
        Insert: {
          id?: string;
          label?: string | null;
          key_cipher: string;
          key_last4?: string | null;
          status?: string;
          last_error?: string | null;
          created_at?: string;
          last_used_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["system_ai_keys"]["Insert"]>;
        Relationships: [];
      };
      system_ai_key_usage: {
        Row: { key_id: string; day: string; calls: number; errors: number };
        Insert: { key_id: string; day?: string; calls?: number; errors?: number };
        Update: Partial<Database["public"]["Tables"]["system_ai_key_usage"]["Insert"]>;
        Relationships: [];
      };
      /** Owner-only: the Google address we share Drive material with. */
      member_private: {
        Row: {
          profile_id: string;
          drive_email: string | null;
          drive_email_requested_at: string | null;
          /** Where she works - team-only; never readable by other members. */
          workplace: string | null;
          updated_at: string;
        };
        Insert: {
          profile_id: string;
          drive_email?: string | null;
          drive_email_requested_at?: string | null;
          workplace?: string | null;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["member_private"]["Insert"]>;
        Relationships: [];
      };
      member_crm: {
        Row: {
          profile_id: string;
          is_vip: boolean;
          vip_reason: string | null;
          internal_notes: string | null;
          internal_tags: string[];
          updated_at: string;
        };
        Insert: {
          profile_id: string;
          is_vip?: boolean;
          vip_reason?: string | null;
          internal_notes?: string | null;
          internal_tags?: string[];
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["member_crm"]["Insert"]>;
        Relationships: [];
      };
      mentor_profiles: {
        Row: {
          profile_id: string;
          years_experience: number | null;
          domains: string[];
          reviews_cv: boolean;
          reviews_interviews: boolean;
          leads_sessions: boolean;
          availability: MentorAvailability;
        } & Timestamps;
        Insert: {
          profile_id: string;
          years_experience?: number | null;
          domains?: string[];
          reviews_cv?: boolean;
          reviews_interviews?: boolean;
          leads_sessions?: boolean;
          availability?: MentorAvailability;
        };
        Update: Partial<Database["public"]["Tables"]["mentor_profiles"]["Insert"]>;
        Relationships: [];
      };
      mentorships: {
        Row: {
          id: string;
          mentor_id: string;
          mentee_id: string;
          status: string;
          started_at: string;
        };
        Insert: { id?: string; mentor_id: string; mentee_id: string; status?: string; started_at?: string };
        Update: Partial<Database["public"]["Tables"]["mentorships"]["Insert"]>;
        Relationships: [];
      };
      subscriptions: {
        Row: {
          id: string;
          profile_id: string;
          provider: string;
          provider_sub_id: string | null;
          plan: SubscriptionPlan;
          status: SubscriptionStatus;
          min_term_months: number;
          current_period_end: string | null;
          started_at: string;
          canceled_at: string | null;
          /** The "מסתיים בעוד יומיים" reminder went out (once). */
          ending_reminder_sent_at: string | null;
          /** The "המנוי הסתיים" notice went out (once). */
          ended_email_sent_at: string | null;
        } & Timestamps;
        Insert: {
          id?: string;
          profile_id: string;
          provider?: string;
          provider_sub_id?: string | null;
          plan?: SubscriptionPlan;
          status?: SubscriptionStatus;
          min_term_months?: number;
          current_period_end?: string | null;
          started_at?: string;
          canceled_at?: string | null;
          ending_reminder_sent_at?: string | null;
          ended_email_sent_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["subscriptions"]["Insert"]>;
        Relationships: [];
      };
      payments: {
        Row: {
          id: string;
          subscription_id: string | null;
          profile_id: string;
          provider_payment_id: string | null;
          amount_agorot: number;
          currency: string;
          status: PaymentStatus;
          paid_at: string | null;
          raw: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          subscription_id?: string | null;
          profile_id: string;
          provider_payment_id?: string | null;
          amount_agorot: number;
          currency?: string;
          status?: PaymentStatus;
          paid_at?: string | null;
          raw?: Json | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["payments"]["Insert"]>;
        Relationships: [];
      };
      config_questions: {
        Row: {
          id: string;
          key: string;
          label_he: string;
          field_type: FieldType;
          required: boolean;
          sort_order: number;
          active: boolean;
          scope: QuestionScope;
          options: Json;
          taxonomy_kind: TaxonomyKind | null;
          depends_on: string | null;
          intake_track: string; // 'both' | 'junior' | 'experienced'
          /** May an employer-portal client see the answer to this question? */
          employer_visible: boolean;
        } & Timestamps;
        Insert: {
          id?: string;
          key: string;
          label_he: string;
          field_type?: FieldType;
          required?: boolean;
          sort_order?: number;
          active?: boolean;
          scope?: QuestionScope;
          options?: Json;
          taxonomy_kind?: TaxonomyKind | null;
          depends_on?: string | null;
          intake_track?: string;
          employer_visible?: boolean;
        };
        Update: Partial<Database["public"]["Tables"]["config_questions"]["Insert"]>;
        Relationships: [];
      };
      config_taxonomies: {
        Row: {
          id: string;
          kind: TaxonomyKind;
          value: string;
          label_he: string;
          /** Group heading (e.g. "פרונטאנד") - techs render grouped by it. */
          group_he: string | null;
          sort_order: number;
          active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          kind: TaxonomyKind;
          value: string;
          label_he: string;
          group_he?: string | null;
          sort_order?: number;
          active?: boolean;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["config_taxonomies"]["Insert"]>;
        Relationships: [];
      };
      profile_answers: {
        Row: {
          id: string;
          profile_id: string;
          question_id: string;
          value: Json | null;
        } & Timestamps;
        Insert: {
          id?: string;
          profile_id: string;
          question_id: string;
          value?: Json | null;
        };
        Update: Partial<Database["public"]["Tables"]["profile_answers"]["Insert"]>;
        Relationships: [];
      };
      posts: {
        Row: {
          id: string;
          author_id: string;
          kind: PostKind;
          intent: PostIntent;
          body: string;
          /** Explicit subject line (6/9); null falls back to the body's first line. */
          title: string | null;
          tech_tags: string[];
          is_official: boolean;
          is_pinned: boolean;
          status: PostStatus;
          /** Set when the author fixed her words inside the edit window. */
          edited_at: string | null;
          /** Trigger-maintained counters - the list never recounts raw rows. */
          reply_count: number;
          like_count: number;
          last_reply_at: string | null;
        } & Timestamps;
        Insert: {
          id?: string;
          author_id: string;
          kind?: PostKind;
          intent?: PostIntent;
          body: string;
          title?: string | null;
          tech_tags?: string[];
          is_official?: boolean;
          is_pinned?: boolean;
          edited_at?: string | null;
          status?: PostStatus;
        };
        Update: Partial<Database["public"]["Tables"]["posts"]["Insert"]>;
        Relationships: [];
      };
      /** Cached live-site screenshots inlined as base64 (Netfree-safe, 9/9). */
      site_thumbnails: {
        Row: {
          url_hash: string;
          url: string;
          content_type: string;
          data_base64: string;
          fetched_at: string;
        };
        Insert: {
          url_hash: string;
          url: string;
          content_type: string;
          data_base64: string;
          fetched_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["site_thumbnails"]["Insert"]>;
        Relationships: [];
      };
      /** Which forum topics each member has opened, and when (6/9). */
      post_reads: {
        Row: {
          profile_id: string;
          post_id: string;
          read_at: string;
        };
        Insert: {
          profile_id: string;
          post_id: string;
          read_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["post_reads"]["Insert"]>;
        Relationships: [];
      };
      comments: {
        Row: {
          id: string;
          post_id: string;
          author_id: string;
          body: string;
          edited_at: string | null;
        } & Timestamps;
        Insert: { id?: string; post_id: string; author_id: string; body: string; edited_at?: string | null };
        Update: Partial<Database["public"]["Tables"]["comments"]["Insert"]>;
        Relationships: [];
      };
      reactions: {
        Row: {
          id: string;
          post_id: string;
          profile_id: string;
          kind: ReactionKind;
          created_at: string;
        };
        Insert: { id?: string; post_id: string; profile_id: string; kind?: ReactionKind; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["reactions"]["Insert"]>;
        Relationships: [];
      };
      app_settings: {
        Row: { key: string; value: Json; updated_at: string };
        Insert: { key: string; value?: Json; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["app_settings"]["Insert"]>;
        Relationships: [];
      };
      attachments: {
        Row: {
          id: string;
          profile_id: string;
          context: "post" | "comment" | "message" | "request" | "application" | null;
          context_id: string | null;
          file_path: string;
          file_name: string;
          mime: string;
          size_bytes: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          profile_id: string;
          context?: "post" | "comment" | "message" | "request" | "application" | null;
          context_id?: string | null;
          file_path: string;
          file_name: string;
          mime: string;
          size_bytes: number;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["attachments"]["Insert"]>;
        Relationships: [];
      };
      external_payments: {
        Row: {
          id: string;
          email: string | null;
          phone: string | null;
          zeout: string | null;
          client_name: string | null;
          provider_payment_id: string;
          amount_agorot: number | null;
          plan: string;
          raw: Json | null;
          claimed_by: string | null;
          claimed_at: string | null;
          /** Waits for the admin - never activates anyone on its own. */
          needs_review: boolean;
          /** Why it waits: an unauthenticated caller, or money that is not membership money. */
          review_reason: "unverified_caller" | "not_membership" | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          needs_review?: boolean;
          review_reason?: "unverified_caller" | "not_membership" | null;
          email?: string | null;
          phone?: string | null;
          zeout?: string | null;
          client_name?: string | null;
          provider_payment_id: string;
          amount_agorot?: number | null;
          plan?: string;
          raw?: Json | null;
          claimed_by?: string | null;
          claimed_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["external_payments"]["Insert"]>;
        Relationships: [];
      };
      session_feedback: {
        Row: {
          session_id: string;
          profile_id: string;
          attended: boolean;
          content_rating: number | null;
          practical_rating: number | null;
          clarity_rating: number | null;
          speaker_rating: number | null;
          comment: string | null;
          created_at: string;
        };
        Insert: {
          session_id: string;
          profile_id: string;
          attended: boolean;
          content_rating?: number | null;
          practical_rating?: number | null;
          clarity_rating?: number | null;
          speaker_rating?: number | null;
          comment?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["session_feedback"]["Insert"]>;
        Relationships: [];
      };
      mentor_bonus_points: {
        Row: {
          id: string;
          mentor_id: string;
          points: number;
          reason: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          mentor_id: string;
          points: number;
          reason?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["mentor_bonus_points"]["Insert"]>;
        Relationships: [];
      };
      member_requests: {
        Row: {
          id: string;
          profile_id: string;
          subject: string;
          body: string;
          status: "open" | "handled";
          handled_at: string | null;
          handled_by: string | null;
          handled_by_name: string | null;
          reply: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          profile_id: string;
          subject: string;
          body: string;
          status?: "open" | "handled";
          handled_at?: string | null;
          handled_by?: string | null;
          handled_by_name?: string | null;
          reply?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["member_requests"]["Insert"]>;
        Relationships: [];
      };
      session_reminders: {
        Row: {
          session_id: string;
          stage: "morning" | "t30" | "start";
          sent_at: string;
          recipients: number;
        };
        Insert: {
          session_id: string;
          stage: "morning" | "t30" | "start";
          sent_at?: string;
          recipients?: number;
        };
        Update: Partial<Database["public"]["Tables"]["session_reminders"]["Insert"]>;
        Relationships: [];
      };
      /** Admin-only note on one application (member × job) - see the migration. */
      application_notes: {
        Row: {
          application_id: string;
          note: string | null;
          updated_at: string;
        };
        Insert: {
          application_id: string;
          note?: string | null;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["application_notes"]["Insert"]>;
        Relationships: [];
      };
      /** Feedback with no enrollment dependency (admins, gifted courses). */
      course_feedback: {
        Row: {
          profile_id: string;
          course_id: string;
          rating: number | null;
          feedback: string | null;
          updated_at: string;
        };
        Insert: {
          profile_id: string;
          course_id: string;
          rating?: number | null;
          feedback?: string | null;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["course_feedback"]["Insert"]>;
        Relationships: [];
      };
      /** Per-recipient reminder queue - drained in bounded batches by the tick. */
      session_reminder_queue: {
        Row: {
          session_id: string;
          stage: string;
          profile_id: string;
          sent_at: string | null;
          created_at: string;
        };
        Insert: {
          session_id: string;
          stage: string;
          profile_id: string;
          sent_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["session_reminder_queue"]["Insert"]>;
        Relationships: [];
      };
      admin_alerts: {
        Row: {
          id: string;
          kind: string;
          severity: "critical" | "warning" | "info";
          title: string;
          body: string | null;
          context: Json | null;
          dedupe_key: string | null;
          count: number;
          created_at: string;
          last_seen_at: string;
          read_at: string | null;
        };
        Insert: {
          id?: string;
          kind: string;
          severity?: "critical" | "warning" | "info";
          title: string;
          body?: string | null;
          context?: Json | null;
          dedupe_key?: string | null;
          count?: number;
          created_at?: string;
          last_seen_at?: string;
          read_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["admin_alerts"]["Insert"]>;
        Relationships: [];
      };
      articles: {
        Row: {
          id: string;
          title: string;
          excerpt: string | null;
          url: string | null;
          /** Rich in-app content (sanitizeArticleHtml) - the alternative to url. */
          body_html: string | null;
          category: string | null;
          author_name: string | null;
          is_published: boolean;
          created_at: string;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          title: string;
          excerpt?: string | null;
          url?: string | null;
          body_html?: string | null;
          category?: string | null;
          author_name?: string | null;
          is_published?: boolean;
          created_at?: string;
          updated_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["articles"]["Insert"]>;
        Relationships: [];
      };
      jobs: {
        Row: {
          id: string;
          open_to_all: boolean;
          open_to_experienced: boolean;
          company: string;
          title: string;
          source: JobSource;
          location: string | null;
          region: string | null;
          employment_type: EmploymentType;
          description: string;
          tech_tags: string[];
          external_url: string | null;
          target_criteria: Json;
          logo_variant: number;
          is_visible: boolean;
          status: JobStatus;
          posted_by: string | null;
          /** The portal client this job belongs to, if any. */
          client_id: string | null;
          job_kind: JobKind;
          /** Employer share (1-100) for practicum_percent jobs. */
          practicum_percent: number | null;
          pipeline_status: JobPipelineStatus;
          role_category: string | null;
          description_html: string | null;
          published_at: string | null;
          /** Internal note for the team reviewing this job's applicants. */
          team_note: string | null;
        } & Timestamps;
        Insert: {
          id?: string;
          company: string;
          title: string;
          source?: JobSource;
          location?: string | null;
          region?: string | null;
          employment_type?: EmploymentType;
          description?: string;
          tech_tags?: string[];
          external_url?: string | null;
          target_criteria?: Json;
          client_id?: string | null;
          logo_variant?: number;
          is_visible?: boolean;
          status?: JobStatus;
          posted_by?: string | null;
          job_kind?: JobKind;
          practicum_percent?: number | null;
          pipeline_status?: JobPipelineStatus;
          role_category?: string | null;
          description_html?: string | null;
          published_at?: string | null;
          team_note?: string | null;
          open_to_all?: boolean;
          open_to_experienced?: boolean;
        };
        Update: Partial<Database["public"]["Tables"]["jobs"]["Insert"]>;
        Relationships: [];
      };
      applications: {
        Row: {
          id: string;
          job_id: string;
          applicant_id: string;
          status: ApplicationStatus;
          note: string | null;
          submitted_at: string;
          /** The CV she attached for this job - what the client downloads. */
          cv_document_id: string | null;
          /** {question_id: answer, fit: "..."} */
          answers: Json | null;
          admin_mark: "optional" | "not_fit" | "approved" | null;
          admin_mark_reason: string | null;
          sent_to_client_at: string | null;
          edited_at: string | null;
          previous_versions: Json;
          /** When the end-of-review outcome email went out (regret / submitted). */
          outcome_email_sent_at: string | null;
          closed_email_sent_at: string | null;
        } & Timestamps;
        Insert: {
          id?: string;
          job_id: string;
          applicant_id: string;
          status?: ApplicationStatus;
          note?: string | null;
          submitted_at?: string;
          cv_document_id?: string | null;
          answers?: Json | null;
          admin_mark?: "optional" | "not_fit" | "approved" | null;
          admin_mark_reason?: string | null;
          sent_to_client_at?: string | null;
          edited_at?: string | null;
          previous_versions?: Json;
          outcome_email_sent_at?: string | null;
          closed_email_sent_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["applications"]["Insert"]>;
        Relationships: [];
      };
      saved_jobs: {
        Row: { job_id: string; profile_id: string; created_at: string };
        Insert: { job_id: string; profile_id: string; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["saved_jobs"]["Insert"]>;
        Relationships: [];
      };
      /** Institution contact people (רכזות) - the coordinator portal's users. */
      institution_contacts: {
        Row: { id: string; full_name: string; email: string | null; phone: string | null; notes: string | null; portal_enabled: boolean; created_at: string; updated_at: string };
        Insert: { id?: string; full_name: string; email?: string | null; phone?: string | null; notes?: string | null; portal_enabled?: boolean; created_at?: string; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["institution_contacts"]["Insert"]>;
        Relationships: [];
      };
      /** contact ↔ institution (study_place value) - many to many. */
      institution_contact_links: {
        Row: { contact_id: string; institution: string; manages_reviews: boolean };
        Insert: { contact_id: string; institution: string; manages_reviews?: boolean };
        Update: Partial<Database["public"]["Tables"]["institution_contact_links"]["Insert"]>;
        Relationships: [];
      };
      /** A coordinator's private assessment of one graduate. Unlinked women
       *  (not yet in the community) are keyed by graduate_email (16/9). */
      coordinator_reviews: {
        Row: {
          id: string; contact_id: string; profile_id: string | null;
          graduate_email: string | null;
          communication: number | null; talent: number | null; note: string | null;
          talent_label: string | null; communication_label: string | null;
          found_job: boolean | null; found_job_place: string | null;
          created_at: string; updated_at: string;
        };
        Insert: {
          id?: string; contact_id: string; profile_id?: string | null;
          graduate_email?: string | null;
          communication?: number | null; talent?: number | null; note?: string | null;
          talent_label?: string | null; communication_label?: string | null;
          found_job?: boolean | null; found_job_place?: string | null;
          created_at?: string; updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["coordinator_reviews"]["Insert"]>;
        Relationships: [];
      };
      coordinator_otp: {
        Row: { email: string; code_hash: string; expires_at: string; attempts: number; created_at: string };
        Insert: { email: string; code_hash: string; expires_at: string; attempts?: number; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["coordinator_otp"]["Insert"]>;
        Relationships: [];
      };
      contact_emails: {
        Row: { id: string; contact_id: string; subject: string | null; body: string; created_at: string };
        Insert: { id?: string; contact_id: string; subject?: string | null; body: string; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["contact_emails"]["Insert"]>;
        Relationships: [];
      };
      /** The Nedarim standing-orders registry, loaded from the owner's export. */
      nedarim_kevas: {
        Row: {
          keva_id: string;
          client_name: string | null;
          email: string | null;
          start_date: string | null;
          end_date: string | null;
          charges_limit: string | null;
          amount_agorot: number | null;
          frozen_at: string | null;
          frozen_source: string | null;
          updated_at: string;
        };
        Insert: {
          keva_id: string;
          client_name?: string | null;
          email?: string | null;
          start_date?: string | null;
          end_date?: string | null;
          charges_limit?: string | null;
          amount_agorot?: number | null;
          frozen_at?: string | null;
          frozen_source?: string | null;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["nedarim_kevas"]["Insert"]>;
        Relationships: [];
      };
      /** Jobs a member hid from HER board (member feedback, 14/9). */
      hidden_jobs: {
        Row: { job_id: string; profile_id: string; created_at: string };
        Insert: { job_id: string; profile_id: string; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["hidden_jobs"]["Insert"]>;
        Relationships: [];
      };
      job_offers: {
        Row: { id: string; job_id: string; profile_id: string; sent_at: string };
        Insert: { id?: string; job_id: string; profile_id: string; sent_at?: string };
        Update: Partial<Database["public"]["Tables"]["job_offers"]["Insert"]>;
        Relationships: [];
      };
      courses: {
        Row: {
          id: string;
          title: string;
          category: string | null;
          tech_tags: string[];
          lessons_count: number;
          duration_hours: number;
          instructor: string | null;
          drive_url: string | null;
          cover_variant: number;
          is_published: boolean;
          /** The Excel import key - one course per קוד קורס. */
          code: number | null;
          /** drive (a folder we share) | external (a link + shared login on another site, 11/10). */
          access_kind: string;
        } & Timestamps;
        Insert: {
          id?: string;
          access_kind?: string;
          title: string;
          category?: string | null;
          tech_tags?: string[];
          lessons_count?: number;
          duration_hours?: number;
          instructor?: string | null;
          drive_url?: string | null;
          cover_variant?: number;
          is_published?: boolean;
          code?: number | null;
        };
        Update: Partial<Database["public"]["Tables"]["courses"]["Insert"]>;
        Relationships: [];
      };
      enrollments: {
        Row: {
          id: string;
          profile_id: string;
          course_id: string;
          status: EnrollmentStatus;
          progress_pct: number;
          shared_to_email: string | null;
          last_switch_month: string | null;
          started_at: string;
          switched_at: string | null;
          studied: boolean;
          rating: number | null;
          feedback: string | null;
        } & Timestamps;
        Insert: {
          id?: string;
          profile_id: string;
          course_id: string;
          status?: EnrollmentStatus;
          progress_pct?: number;
          shared_to_email?: string | null;
          last_switch_month?: string | null;
          started_at?: string;
          switched_at?: string | null;
          studied?: boolean;
          rating?: number | null;
          feedback?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["enrollments"]["Insert"]>;
        Relationships: [];
      };
      recordings: {
        Row: {
          id: string;
          title: string;
          category: string | null;
          duration_sec: number;
          video_url: string | null;
          is_free: boolean;
          session_id: string | null;
          cover_variant: number;
          published_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          category?: string | null;
          duration_sec?: number;
          video_url?: string | null;
          is_free?: boolean;
          session_id?: string | null;
          cover_variant?: number;
          published_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["recordings"]["Insert"]>;
        Relationships: [];
      };
      recording_views: {
        Row: { recording_id: string; profile_id: string; watched_at: string };
        Insert: { recording_id: string; profile_id: string; watched_at?: string };
        Update: Partial<Database["public"]["Tables"]["recording_views"]["Insert"]>;
        Relationships: [];
      };
      sessions: {
        Row: {
          id: string;
          title: string;
          topic: string | null;
          leader_id: string | null;
          scheduled_at: string;
          zoom_url: string | null;
          status: SessionStatus;
          is_published: boolean;
          recording_id: string | null;
          canceled_at: string | null;
          /** Recording open to the whole community, free tier included. */
          open_to_all: boolean;
          /** Downloadable handouts - plain URLs the admin pastes. */
          syllabus_url: string | null;
          pre_topics: string | null;
          materials_url: string | null;
          /** Planned length, minutes - shown in admin and on the events screen. */
          duration_minutes: number | null;
          /** Ask ״היית איתנו בסשן?״ after it - off for a Q&A (the owner, 17/11). */
          feedback_enabled: boolean;
        } & Timestamps;
        Insert: {
          id?: string;
          title: string;
          topic?: string | null;
          leader_id?: string | null;
          scheduled_at: string;
          zoom_url?: string | null;
          status?: SessionStatus;
          is_published?: boolean;
          recording_id?: string | null;
          open_to_all?: boolean;
          canceled_at?: string | null;
          syllabus_url?: string | null;
          pre_topics?: string | null;
          materials_url?: string | null;
          duration_minutes?: number | null;
          feedback_enabled?: boolean;
        };
        Update: Partial<Database["public"]["Tables"]["sessions"]["Insert"]>;
        Relationships: [];
      };
      external_applications: {
        Row: {
          id: string;
          job_id: string;
          email: string;
          note: string | null;
          created_by: string | null;
          created_at: string;
          claimed_profile_id: string | null;
          claimed_at: string | null;
        };
        Insert: {
          id?: string;
          job_id: string;
          email: string;
          note?: string | null;
          created_by?: string | null;
          created_at?: string;
          claimed_profile_id?: string | null;
          claimed_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["external_applications"]["Insert"]>;
        Relationships: [];
      };
      conversations: {
        Row: {
          id: string;
          a_id: string;
          b_id: string;
          last_message_at: string;
          created_at: string;
          /** ⭐ ״לחזור אליה״ - set by an admin participant (30/10); null = no star. */
          starred_at: string | null;
          starred_by: string | null;
        };
        Insert: {
          id?: string;
          a_id: string;
          b_id: string;
          last_message_at?: string;
          created_at?: string;
          starred_at?: string | null;
          starred_by?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["conversations"]["Insert"]>;
        Relationships: [];
      };
      messages: {
        Row: {
          id: string;
          conversation_id: string;
          sender_id: string;
          body: string;
          read_at: string | null;
          created_at: string;
          /** One emoji per participant, keyed by profile id. */
          reactions: Json;
          /** The quoted message (chat reply), when there is one. */
          reply_to_id: string | null;
          /** Set once the grace-period email cron handled this message. */
          email_notified_at: string | null;
          /** Set when the sender edited her message (15-minute window). */
          edited_at: string | null;
        };
        Insert: {
          id?: string;
          conversation_id: string;
          sender_id: string;
          body: string;
          read_at?: string | null;
          created_at?: string;
          reactions?: Json;
          reply_to_id?: string | null;
          email_notified_at?: string | null;
          edited_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["messages"]["Insert"]>;
        Relationships: [];
      };
      cv_reviews: {
        Row: {
          id: string;
          profile_id: string;
          source: CvSource;
          reviewer_id: string | null;
          language: string;
          score: number | null;
          summary: string | null;
          insights: Json;
          job_fit: Json | null;
          cv_text: string | null;
          cv_document_id: string | null;
          checked_file_path: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          profile_id: string;
          source?: CvSource;
          reviewer_id?: string | null;
          language?: string;
          score?: number | null;
          summary?: string | null;
          insights?: Json;
          job_fit?: Json | null;
          cv_text?: string | null;
          cv_document_id?: string | null;
          checked_file_path?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["cv_reviews"]["Insert"]>;
        Relationships: [];
      };
      interview_sessions: {
        Row: {
          id: string;
          profile_id: string;
          agent: InterviewAgent;
          tech_tags: string[];
          difficulty: InterviewDifficulty;
          status: InterviewStatus;
          created_at: string;
          ended_at: string | null;
        };
        Insert: {
          id?: string;
          profile_id: string;
          agent?: InterviewAgent;
          tech_tags?: string[];
          difficulty?: InterviewDifficulty;
          status?: InterviewStatus;
          created_at?: string;
          ended_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["interview_sessions"]["Insert"]>;
        Relationships: [];
      };
      interview_turns: {
        Row: { id: string; session_id: string; role: TurnRole; text: string; created_at: string };
        Insert: { id?: string; session_id: string; role: TurnRole; text: string; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["interview_turns"]["Insert"]>;
        Relationships: [];
      };
      interview_feedback: {
        Row: {
          id: string;
          session_id: string;
          overall_score: number | null;
          summary: string | null;
          strengths: Json;
          improvements: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          session_id: string;
          overall_score?: number | null;
          summary?: string | null;
          strengths?: Json;
          improvements?: Json;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["interview_feedback"]["Insert"]>;
        Relationships: [];
      };
      user_ai_keys: {
        Row: {
          id: string;
          profile_id: string;
          provider: string;
          label: string | null;
          key_cipher: string;
          key_last4: string | null;
          status: string;
          last_error: string | null;
          created_at: string;
          last_used_at: string | null;
        };
        Insert: {
          id?: string;
          profile_id: string;
          provider?: string;
          label?: string | null;
          key_cipher: string;
          key_last4?: string | null;
          status?: string;
          last_error?: string | null;
          created_at?: string;
          last_used_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["user_ai_keys"]["Insert"]>;
        Relationships: [];
      };
      cv_documents: {
        Row: {
          id: string;
          profile_id: string;
          label: string;
          language: CvLanguage;
          file_path: string;
          file_name: string | null;
          created_at: string;
          /** The CV she marked as hers by default - one per member (partial unique index). */
          is_default: boolean;
        };
        Insert: {
          id?: string;
          profile_id: string;
          label: string;
          language?: CvLanguage;
          file_path: string;
          file_name?: string | null;
          created_at?: string;
          is_default?: boolean;
        };
        Update: Partial<Database["public"]["Tables"]["cv_documents"]["Insert"]>;
        Relationships: [];
      };
      content_links: {
        Row: {
          id: string;
          owner_type: ContentOwner;
          owner_id: string;
          kind: LinkKind;
          title: string;
          url: string;
          sort_order: number;
          created_at: string;
          /** The course unit (קוביה) this link belongs to; legacy links have none. */
          unit_id: string | null;
        };
        Insert: {
          id?: string;
          owner_type: ContentOwner;
          owner_id: string;
          kind?: LinkKind;
          title: string;
          url: string;
          sort_order?: number;
          created_at?: string;
          unit_id?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["content_links"]["Insert"]>;
        Relationships: [];
      };
      course_units: {
        Row: {
          id: string;
          course_id: string;
          name: string;
          year: number | null;
          sort_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          course_id: string;
          name: string;
          year?: number | null;
          sort_order?: number;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["course_units"]["Insert"]>;
        Relationships: [];
      };
      content_shares: {
        Row: {
          /** The address this share was granted to (may differ from the current one). */
          granted_email?: string | null;
          id: string;
          owner_type: ContentOwner;
          owner_id: string;
          profile_id: string;
          status: ShareStatus;
          created_at: string;
          shared_at: string | null;
          revoked_at: string | null;
          /** An admin handed her this course on purpose - it outlives her enrolment. */
          granted_manually: boolean;
        };
        Insert: {
          id?: string;
          owner_type: ContentOwner;
          owner_id: string;
          profile_id: string;
          status?: ShareStatus;
          created_at?: string;
          shared_at?: string | null;
          revoked_at?: string | null;
          granted_email?: string | null;
          granted_manually?: boolean;
        };
        Update: Partial<Database["public"]["Tables"]["content_shares"]["Insert"]>;
        Relationships: [];
      };
      /**
       * Free-tier reads. Same rows as `sessions`/`recordings` minus the paid
       * goods (zoom_url / video_url), so a member without a subscription has
       * nothing to leak even straight from the API.
       */
      sessions_public: {
        Row: Omit<
          Database["public"]["Tables"]["sessions"]["Row"],
          "zoom_url" | "leader_id" | "materials_url"
        >;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      recordings_public: {
        Row: Omit<Database["public"]["Tables"]["recordings"]["Row"], "video_url">;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      /**
       * The paid-only columns of the sessions an admin shared with the caller
       * personally (content_shares.granted_manually, not revoked) - a free
       * member's way into one specific session (1/11).
       */
      sessions_shared_with_me: {
        Row: { id: string; zoom_url: string | null; materials_url: string | null };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      /** The curated recordings of those personally shared sessions, video included. */
      recordings_shared_with_me: {
        Row: { id: string; session_id: string | null; video_url: string | null };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      /**
       * Every time a member opens course/session material. `owner_type`/
       * `owner_id` are what an admin actually reads ("she watched this
       * session"); `link_id` is the specific video when there is one, and is
       * nullable so deleting a link never erases the history.
       * The owner columns land with supabase/_content_access_log.sql - the app
       * falls back to the legacy {link_id, profile_id} insert until it runs.
       */
      /** ״איפה אני אוחזת״ (2/12): her own ״סיימתי״ tick per lesson. */
      content_progress: {
        Row: { profile_id: string; link_id: string; done_at: string };
        Insert: { profile_id: string; link_id: string; done_at?: string };
        Update: Partial<Database["public"]["Tables"]["content_progress"]["Insert"]>;
        Relationships: [];
      };
      content_views: {
        Row: {
          id: string;
          link_id: string | null;
          profile_id: string;
          created_at: string;
          owner_type?: ContentOwner | null;
          owner_id?: string | null;
          /** How she got in: unlock | embed | open. */
          source?: string | null;
        };
        Insert: {
          id?: string;
          link_id?: string | null;
          profile_id: string;
          created_at?: string;
          owner_type?: ContentOwner | null;
          owner_id?: string | null;
          source?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["content_views"]["Insert"]>;
        Relationships: [];
      };
      /**
       * Admin rollup of `content_views`: member × content → how many opens,
       * first and last. Admin-only inside the view itself (is_admin()), the
       * same pattern as `sessions_public`.
       */
      content_open_stats: {
        Row: {
          profile_id: string;
          owner_type: ContentOwner;
          owner_id: string;
          opens: number;
          first_open: string;
          last_open: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      reports: {
        Row: {
          id: string;
          target_type: ReportTarget;
          target_id: string;
          reporter_id: string;
          reason: string | null;
          status: ReportStatus;
          created_at: string;
        };
        Insert: {
          id?: string;
          target_type: ReportTarget;
          target_id: string;
          reporter_id: string;
          reason?: string | null;
          status?: ReportStatus;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["reports"]["Insert"]>;
        Relationships: [];
      };
      job_candidate_reviews: {
        Row: {
          job_id: string;
          profile_id: string;
          status: "new" | "fit" | "maybe" | "no";
          ai_score: number | null;
          ai_reason: string | null;
          updated_by: string | null;
          updated_at: string;
        };
        Insert: {
          job_id: string;
          profile_id: string;
          status?: "new" | "fit" | "maybe" | "no";
          ai_score?: number | null;
          ai_reason?: string | null;
          updated_by?: string | null;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["job_candidate_reviews"]["Insert"]>;
        Relationships: [];
      };
      ai_tool_runs: {
        Row: {
          id: string;
          tool: string;
          profile_id: string | null;
          ok: boolean;
          error: string | null;
          meta: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          tool: string;
          profile_id?: string | null;
          ok: boolean;
          error?: string | null;
          meta?: Json | null;
        };
        Update: Partial<Database["public"]["Tables"]["ai_tool_runs"]["Insert"]>;
        Relationships: [];
      };
      wa_contacts: {
        Row: {
          id: string;
          wa_id: string;
          display_name: string | null;
          profile_id: string | null;
          last_message_at: string | null;
          last_inbound_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          wa_id: string;
          display_name?: string | null;
          profile_id?: string | null;
          last_message_at?: string | null;
          last_inbound_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["wa_contacts"]["Insert"]>;
        Relationships: [];
      };
      /** Per-admin "I looked at this conversation" stamp (11/10) - the badge and the חדש marker are per team member. */
      wa_contact_reads: {
        Row: { contact_id: string; admin_id: string; read_at: string };
        Insert: { contact_id: string; admin_id: string; read_at?: string };
        Update: Partial<Database["public"]["Tables"]["wa_contact_reads"]["Insert"]>;
        Relationships: [];
      };
      wa_messages: {
        Row: {
          id: string;
          contact_id: string;
          direction: "in" | "out";
          body: string;
          kind: string;
          media_path: string | null;
          media_mime: string | null;
          filename: string | null;
          template_params: Json | null;
          email_notified_at: string | null;
          wa_message_id: string | null;
          status: "received" | "sent" | "delivered" | "read" | "failed";
          template_name: string | null;
          error: string | null;
          sent_by: string | null;
          raw: Json | null;
          /** The message this one corrects (the inbox's ״עריכה״, 5/11) - a new message quoting the original. */
          edit_of: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          contact_id: string;
          direction: "in" | "out";
          body: string;
          kind?: string;
          media_path?: string | null;
          media_mime?: string | null;
          filename?: string | null;
          template_params?: Json | null;
          email_notified_at?: string | null;
          wa_message_id?: string | null;
          status?: "received" | "sent" | "delivered" | "read" | "failed";
          template_name?: string | null;
          error?: string | null;
          sent_by?: string | null;
          raw?: Json | null;
          edit_of?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["wa_messages"]["Insert"]>;
        Relationships: [];
      };
      personal_emails: {
        Row: {
          id: string;
          profile_id: string;
          sender_id: string | null;
          kind: string; // 'personal' | 'mentor_decline'
          body: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          profile_id: string;
          sender_id?: string | null;
          kind?: string;
          body: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["personal_emails"]["Insert"]>;
        Relationships: [];
      };
      hire_banner_seen: {
        Row: { profile_id: string; seen_hire_ids: string[]; updated_at: string };
        Insert: { profile_id: string; seen_hire_ids?: string[]; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["hire_banner_seen"]["Insert"]>;
        Relationships: [];
      };
      grade_sheets: {
        Row: { id: string; profile_id: string; label: string; file_path: string; file_name: string; created_at: string };
        Insert: { id?: string; profile_id: string; label: string; file_path: string; file_name: string; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["grade_sheets"]["Insert"]>;
        Relationships: [];
      };
      profile_reminders: {
        Row: { id: string; profile_id: string; kind: string; sent_at: string };
        Insert: { id?: string; profile_id: string; kind?: string; sent_at?: string };
        Update: Partial<Database["public"]["Tables"]["profile_reminders"]["Insert"]>;
        Relationships: [];
      };
      hackathon_registrations: {
        Row: { id: string; profile_id: string; challenge_key: string; partner_profile_id: string | null; partner_confirmed_at: string | null; created_at: string; updated_at: string };
        Insert: { id?: string; profile_id: string; challenge_key: string; partner_profile_id?: string | null; partner_confirmed_at?: string | null; created_at?: string; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["hackathon_registrations"]["Insert"]>;
        Relationships: [];
      };
      arena_questions: {
        Row: { id: string; author_id: string; title: string; body: string; target_mentor_id: string | null; ai_only: boolean; is_private: boolean; topic: string | null; status: string; created_at: string; updated_at: string; answered_at: string | null; pinned_at: string | null; nudged_at: string | null; closed_at: string | null };
        Insert: { id?: string; author_id: string; title: string; body: string; target_mentor_id?: string | null; ai_only?: boolean; is_private?: boolean; topic?: string | null; status?: string; created_at?: string; updated_at?: string; answered_at?: string | null; pinned_at?: string | null; nudged_at?: string | null; closed_at?: string | null };
        Update: Partial<Database["public"]["Tables"]["arena_questions"]["Insert"]>;
        Relationships: [];
      };
      /** זירת הפרויקטים (9/12): a business owner's project the team opens for subscribers. */
      freelance_projects: {
        Row: { id: string; title: string; business_name: string; summary: string; description_html: string | null; description: string; tech_tags: string[]; engagement: FreelanceEngagement; fee_amount: number | null; partner_percent: number | null; monthly_amount: number | null; community_share_percent: number; duration_note: string | null; status: FreelanceProjectStatus; is_visible: boolean; published_at: string | null; closed_at: string | null; chosen_application_id: string | null; created_by: string | null; created_at: string; updated_at: string };
        Insert: { id?: string; title: string; business_name?: string; summary?: string; description_html?: string | null; description?: string; tech_tags?: string[]; engagement?: FreelanceEngagement; fee_amount?: number | null; partner_percent?: number | null; monthly_amount?: number | null; community_share_percent?: number; duration_note?: string | null; status?: FreelanceProjectStatus; is_visible?: boolean; published_at?: string | null; closed_at?: string | null; chosen_application_id?: string | null; created_by?: string | null; created_at?: string; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["freelance_projects"]["Insert"]>;
        Relationships: [];
      };
      freelance_project_questions: {
        Row: { id: string; project_id: string; question: string; answer_type: FreelanceAnswerType; options: Json | null; required: boolean; sort_order: number; created_at: string };
        Insert: { id?: string; project_id: string; question: string; answer_type?: FreelanceAnswerType; options?: Json | null; required?: boolean; sort_order?: number; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["freelance_project_questions"]["Insert"]>;
        Relationships: [];
      };
      freelance_applications: {
        Row: { id: string; project_id: string; applicant_id: string; answers: Json; status: FreelanceApplicationStatus; admin_note: string | null; status_changed_at: string | null; status_email_sent_at: string | null; created_at: string; updated_at: string };
        Insert: { id?: string; project_id: string; applicant_id: string; answers?: Json; status?: FreelanceApplicationStatus; admin_note?: string | null; status_changed_at?: string | null; status_email_sent_at?: string | null; created_at?: string; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["freelance_applications"]["Insert"]>;
        Relationships: [];
      };
      member_systems: {
        Row: { id: string; profile_id: string; url: string; description: string; client: string; sort_order: number; created_at: string; updated_at: string };
        Insert: { id?: string; profile_id: string; url: string; description: string; client?: string; sort_order?: number; created_at?: string; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["member_systems"]["Insert"]>;
        Relationships: [];
      };
      business_leads: {
        Row: { id: string; full_name: string; business_name: string; email: string; phone: string; field: string; team_size: string; tools: string[]; tools_other: string; challenges: string[]; challenge_other: string; direction: string; note: string; source: string; partner_id: string | null; channel: BusinessLeadChannel; added_by: string | null; status: BusinessLeadStatus; admin_note: string; status_changed_at: string | null; handled_by: string | null; project_id: string | null; created_at: string; updated_at: string };
        Insert: { id?: string; full_name: string; business_name?: string; email: string; phone: string; field?: string; team_size?: string; tools?: string[]; tools_other?: string; challenges?: string[]; challenge_other?: string; direction?: string; note?: string; source?: string; partner_id?: string | null; channel?: BusinessLeadChannel; added_by?: string | null; status?: BusinessLeadStatus; admin_note?: string; status_changed_at?: string | null; handled_by?: string | null; project_id?: string | null; created_at?: string; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["business_leads"]["Insert"]>;
        Relationships: [];
      };
      business_partners: {
        Row: { id: string; slug: string; name: string; note: string; is_default: boolean; is_active: boolean; visits: number; created_by: string | null; created_at: string; updated_at: string };
        Insert: { id?: string; slug: string; name: string; note?: string; is_default?: boolean; is_active?: boolean; visits?: number; created_by?: string | null; created_at?: string; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["business_partners"]["Insert"]>;
        Relationships: [];
      };
      email_opt_outs: {
        Row: {
          email: string;
          kind: string;
          reason: string | null;
          profile_id: string | null;
          created_at: string;
        };
        Insert: {
          email: string;
          kind?: string;
          reason?: string | null;
          profile_id?: string | null;
          created_at?: string;
        };
        Update: {
          email?: string;
          kind?: string;
          reason?: string | null;
          profile_id?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      arena_presence: {
        Row: { profile_id: string; until: string; updated_at: string };
        Insert: { profile_id: string; until: string; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["arena_presence"]["Insert"]>;
        Relationships: [];
      };
      arena_answers: {
        Row: { id: string; question_id: string; mentor_id: string; author_role: string; body: string; helpful_at: string | null; created_at: string };
        Insert: { id?: string; question_id: string; mentor_id: string; author_role?: string; body: string; helpful_at?: string | null; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["arena_answers"]["Insert"]>;
        Relationships: [];
      };
      hackathon_submissions: {
        Row: { id: string; team_key: string; challenge_key: string; product_url: string | null; repo_url: string | null; architecture: string | null; challenges_solved: string | null; original_feature: string | null; video_url: string | null; video_path: string | null; video_size: number | null; drive_file_id: string | null; catalog_image_drive_id: string | null; catalog_image_caption: string | null; ai_dev_tools: string | null; ai_models: string | null; created_by: string | null; submitted_at: string | null; created_at: string; updated_at: string };
        Insert: { id?: string; team_key: string; challenge_key: string; product_url?: string | null; repo_url?: string | null; architecture?: string | null; challenges_solved?: string | null; original_feature?: string | null; video_url?: string | null; video_path?: string | null; video_size?: number | null; drive_file_id?: string | null; catalog_image_drive_id?: string | null; catalog_image_caption?: string | null; ai_dev_tools?: string | null; ai_models?: string | null; created_by?: string | null; submitted_at?: string | null; created_at?: string; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["hackathon_submissions"]["Insert"]>;
        Relationships: [];
      };
      hackathon_reflections: {
        Row: { profile_id: string; team_key: string; contributed: string | null; learned: string | null; enjoyed: string | null; created_at: string; updated_at: string };
        Insert: { profile_id: string; team_key: string; contributed?: string | null; learned?: string | null; enjoyed?: string | null; created_at?: string; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["hackathon_reflections"]["Insert"]>;
        Relationships: [];
      };
      hackathon_drive_shares: {
        Row: { drive_file_id: string; profile_id: string; created_at: string };
        Insert: { drive_file_id: string; profile_id: string; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["hackathon_drive_shares"]["Insert"]>;
        Relationships: [];
      };
      hackathon_review_requests: {
        Row: { id: string; team_key: string; items: Json; due_at: string; email_subject: string | null; email_html: string | null; sent_at: string | null; sent_to: string[] | null; send_error: string | null; responded_at: string | null; responded_by: string | null; response: Json | null; created_by: string | null; created_at: string; updated_at: string };
        Insert: { id?: string; team_key: string; items?: Json; due_at: string; email_subject?: string | null; email_html?: string | null; sent_at?: string | null; sent_to?: string[] | null; send_error?: string | null; responded_at?: string | null; responded_by?: string | null; response?: Json | null; created_by?: string | null; created_at?: string; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["hackathon_review_requests"]["Insert"]>;
        Relationships: [];
      };
      hackathon_feedback_notes: {
        Row: { id: string; profile_id: string | null; team_key: string | null; display_name: string; audience: string; source: string; source_ref: string | null; source_url: string | null; kind: string; topic: string | null; body: string; written_at: string; hidden_at: string | null; created_by: string | null; created_at: string; updated_at: string };
        Insert: { id?: string; profile_id?: string | null; team_key?: string | null; display_name: string; audience?: string; source: string; source_ref?: string | null; source_url?: string | null; kind?: string; topic?: string | null; body: string; written_at: string; hidden_at?: string | null; created_by?: string | null; created_at?: string; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["hackathon_feedback_notes"]["Insert"]>;
        Relationships: [];
      };
      office_mail: {
        Row: { id: string; gmail_id: string; thread_id: string | null; from_email: string | null; from_name: string | null; profile_id: string | null; matched_by: string | null; subject: string | null; snippet: string | null; body: string | null; sent_at: string; synced_at: string; direction: string; unread: boolean; rfc_message_id: string | null; read_in_app_at: string | null; sent_by: string | null };
        Insert: { id?: string; gmail_id: string; thread_id?: string | null; from_email?: string | null; from_name?: string | null; profile_id?: string | null; matched_by?: string | null; subject?: string | null; snippet?: string | null; body?: string | null; sent_at: string; synced_at?: string; direction?: string; unread?: boolean; rfc_message_id?: string | null; read_in_app_at?: string | null; sent_by?: string | null };
        Update: Partial<Database["public"]["Tables"]["office_mail"]["Insert"]>;
        Relationships: [];
      };
      hackathon_judges: {
        Row: { profile_id: string; added_by: string | null; challenge_keys: string[]; sees_auto_report: boolean; created_at: string };
        Insert: { profile_id: string; added_by?: string | null; challenge_keys?: string[]; sees_auto_report?: boolean; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["hackathon_judges"]["Insert"]>;
        Relationships: [];
      };
      hackathon_scores: {
        Row: { id: string; team_key: string; judge_id: string; works: number; correctness: number; problem: number; original: number; architecture: number; ux: number; presentation: number; notes: Json; comment: string | null; created_at: string; updated_at: string };
        Insert: { id?: string; team_key: string; judge_id: string; works?: number; correctness?: number; problem?: number; original?: number; architecture?: number; ux?: number; presentation?: number; notes?: Json; comment?: string | null; created_at?: string; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["hackathon_scores"]["Insert"]>;
        Relationships: [];
      };
      hackathon_auto_reports: {
        Row: { team_key: string; report: Json; updated_at: string };
        Insert: { team_key: string; report?: Json; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["hackathon_auto_reports"]["Insert"]>;
        Relationships: [];
      };
      /** גמר ההאקתון בשידור חי - see 20261026160000 (26/10). */
      hackathon_live_settings: {
        Row: { id: number; event_name: string; phone_display: string; yemot_token: string; yemot_extension: string; judge_code: string; vote_seconds: number; audience_mode: string; reveal: string; criteria: Json; active_challenge: string | null; theme: string; poll_claimed_at: string | null; last_poll_at: string | null; poll_error: string | null; calls_claimed_at: string | null; connected: number | null; updated_at: string };
        Insert: { id?: number; event_name?: string; phone_display?: string; yemot_token?: string; yemot_extension?: string; judge_code?: string; vote_seconds?: number; audience_mode?: string; reveal?: string; criteria?: Json; active_challenge?: string | null; theme?: string; poll_claimed_at?: string | null; last_poll_at?: string | null; poll_error?: string | null; calls_claimed_at?: string | null; connected?: number | null; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["hackathon_live_settings"]["Insert"]>;
        Relationships: [];
      };
      hackathon_live_challenges: {
        Row: { key: string; name: string; org: string; logos: Json; sort: number; status: string; revealed: boolean; current_finalist_id: string | null; updated_at: string };
        Insert: { key: string; name: string; org?: string; logos?: Json; sort?: number; status?: string; revealed?: boolean; current_finalist_id?: string | null; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["hackathon_live_challenges"]["Insert"]>;
        Relationships: [];
      };
      hackathon_live_finalists: {
        Row: { id: string; challenge_key: string; n: number; name: string; team: string; team_key: string | null; created_at: string };
        Insert: { id?: string; challenge_key: string; n: number; name: string; team?: string; team_key?: string | null; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["hackathon_live_finalists"]["Insert"]>;
        Relationships: [];
      };
      hackathon_live_judges: {
        Row: { id: string; name: string; challenge_key: string | null; token: string; sort: number; created_at: string };
        Insert: { id?: string; name: string; challenge_key?: string | null; token?: string; sort?: number; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["hackathon_live_judges"]["Insert"]>;
        Relationships: [];
      };
      hackathon_live_scores: {
        Row: { judge_id: string; finalist_id: string; scores: Json; updated_at: string };
        Insert: { judge_id: string; finalist_id: string; scores?: Json; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["hackathon_live_scores"]["Insert"]>;
        Relationships: [];
      };
      hackathon_live_questions: {
        Row: { id: string; text: string; options: Json; sort: number; challenge_key: string | null; criterion_key: string | null; status: string; reveal: string; opened_at: string | null; closed_at: string | null; created_at: string };
        Insert: { id?: string; text: string; options?: Json; sort?: number; challenge_key?: string | null; criterion_key?: string | null; status?: string; reveal?: string; opened_at?: string | null; closed_at?: string | null; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["hackathon_live_questions"]["Insert"]>;
        Relationships: [];
      };
      hackathon_live_votes: {
        Row: { key: string; question_id: string | null; phone: string; digit: number; voted_at: string; created_at: string };
        Insert: { key: string; question_id?: string | null; phone: string; digit: number; voted_at: string; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["hackathon_live_votes"]["Insert"]>;
        Relationships: [];
      };
      hackathon_materials: {
        Row: { id: string; challenge_key: string; title: string; file_path: string; size_bytes: number | null; created_at: string };
        Insert: { id?: string; challenge_key: string; title: string; file_path: string; size_bytes?: number | null; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["hackathon_materials"]["Insert"]>;
        Relationships: [];
      };
      course_registrations: {
        Row: {
          id: string;
          course_key: string;
          email: string;
          full_name: string;
          first_name: string | null;
          last_name: string | null;
          reg_code: string | null;
          pay_token: string | null;
          payment_reported_at: string | null;
          payment_amount_agorot: number | null;
          payment_installments: number | null;
          nedarim_transaction_id: string | null;
          confirmation_email_sent_at: string | null;
          phone: string | null;
          profile_id: string | null;
          is_subscriber: boolean;
          membership_note: string | null;
          status: string;
          paid_at: string | null;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          course_key?: string;
          email: string;
          full_name: string;
          first_name?: string | null;
          last_name?: string | null;
          reg_code?: string | null;
          pay_token?: string | null;
          payment_reported_at?: string | null;
          payment_amount_agorot?: number | null;
          payment_installments?: number | null;
          nedarim_transaction_id?: string | null;
          confirmation_email_sent_at?: string | null;
          phone?: string | null;
          profile_id?: string | null;
          is_subscriber?: boolean;
          membership_note?: string | null;
          status?: string;
          paid_at?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["course_registrations"]["Insert"]>;
        Relationships: [];
      };
      /** Hightecourse 2026, the third day - one public registration (single or group) with its payment (17/11). */
      conference_orders: {
        Row: {
          id: string;
          event_key: string;
          short_code: string;
          pay_token: string;
          kind: string;
          company: string | null;
          contact_name: string | null;
          contact_email: string | null;
          invoice_name: string | null;
          company_id: string | null;
          payment_method: string;
          note: string | null;
          participant_count: number;
          unit_price_nis: number;
          amount_nis: number;
          status: string;
          paid_at: string | null;
          payment_reported_at: string | null;
          nedarim_transaction_id: string | null;
          payment_amount_agorot: number | null;
          confirmation_email_sent_at: string | null;
          sheet_synced_at: string | null;
          sheet_error: string | null;
          admin_note: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          event_key?: string;
          short_code: string;
          pay_token: string;
          kind: string;
          company?: string | null;
          contact_name?: string | null;
          contact_email?: string | null;
          invoice_name?: string | null;
          company_id?: string | null;
          payment_method: string;
          note?: string | null;
          participant_count?: number;
          unit_price_nis: number;
          amount_nis: number;
          status?: string;
          paid_at?: string | null;
          payment_reported_at?: string | null;
          nedarim_transaction_id?: string | null;
          payment_amount_agorot?: number | null;
          confirmation_email_sent_at?: string | null;
          sheet_synced_at?: string | null;
          sheet_error?: string | null;
          admin_note?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["conference_orders"]["Insert"]>;
        Relationships: [];
      };
      /** One participant of a conference order (17/11). */
      conference_participants: {
        Row: {
          id: string;
          order_id: string;
          seq: number;
          national_id: string;
          first_name: string;
          last_name: string;
          personal_email: string;
          work_email: string | null;
          phone: string;
          role_title: string | null;
          department: string | null;
          company: string | null;
          sheet_row: number | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          order_id: string;
          seq?: number;
          national_id: string;
          first_name: string;
          last_name: string;
          personal_email: string;
          work_email?: string | null;
          phone: string;
          role_title?: string | null;
          department?: string | null;
          company?: string | null;
          sheet_row?: number | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["conference_participants"]["Insert"]>;
        Relationships: [];
      };
      /** הייטקורס 2026 - the pre-conference mail and the preparation questionnaire, one row per frontal participant (19/11). */
      hc_preconf_participants: {
        Row: {
          id: string;
          source_key: string;
          token: string;
          is_sample: boolean;
          sheet_row: number | null;
          sheet_num: string | null;
          email: string;
          cc_email: string | null;
          id_number: string | null;
          first_name: string;
          last_name: string;
          course_raw: string;
          course: string;
          course_kind: string;
          laptop_required: boolean;
          track: string | null;
          lodging: string | null;
          lodging_paid: string | null;
          private_room: string | null;
          private_room_paid: string | null;
          baby: string | null;
          baby_lodging: string | null;
          baby_lodging_paid: string | null;
          sitter_morning: string | null;
          sitter_morning_paid: string | null;
          sitter_evening: string | null;
          sitter_evening_paid: string | null;
          laptop_own: string | null;
          laptop_rental: string | null;
          laptop_rental_paid: string | null;
          cert_course: string | null;
          role_sheet: string | null;
          office_sheet: string | null;
          company: string | null;
          updated_personal: boolean;
          hold_reason: string | null;
          mail_status: string | null;
          mail_sent_at: string | null;
          mail_error: string | null;
          mail_attempts: number;
          prefill: Json | null;
          answers: Json | null;
          answered_at: string | null;
          removed_at: string | null;
          first_seen_at: string;
          updated_at: string;
          update_mail_status: string | null;
          update_mail_sent_at: string | null;
          update_mail_error: string | null;
          update_mail_course: string | null;
          update_mail_attempts: number;
        };
        Insert: {
          id?: string;
          source_key: string;
          token?: string;
          is_sample?: boolean;
          sheet_row?: number | null;
          sheet_num?: string | null;
          email: string;
          cc_email?: string | null;
          id_number?: string | null;
          first_name?: string;
          last_name?: string;
          course_raw?: string;
          course?: string;
          course_kind?: string;
          laptop_required?: boolean;
          track?: string | null;
          lodging?: string | null;
          lodging_paid?: string | null;
          private_room?: string | null;
          private_room_paid?: string | null;
          baby?: string | null;
          baby_lodging?: string | null;
          baby_lodging_paid?: string | null;
          sitter_morning?: string | null;
          sitter_morning_paid?: string | null;
          sitter_evening?: string | null;
          sitter_evening_paid?: string | null;
          laptop_own?: string | null;
          laptop_rental?: string | null;
          laptop_rental_paid?: string | null;
          cert_course?: string | null;
          role_sheet?: string | null;
          office_sheet?: string | null;
          company?: string | null;
          updated_personal?: boolean;
          hold_reason?: string | null;
          mail_status?: string | null;
          mail_sent_at?: string | null;
          mail_error?: string | null;
          mail_attempts?: number;
          prefill?: Json | null;
          answers?: Json | null;
          answered_at?: string | null;
          removed_at?: string | null;
          first_seen_at?: string;
          updated_at?: string;
          update_mail_status?: string | null;
          update_mail_sent_at?: string | null;
          update_mail_error?: string | null;
          update_mail_course?: string | null;
          update_mail_attempts?: number;
        };
        Update: {
          id?: string;
          source_key?: string;
          token?: string;
          is_sample?: boolean;
          sheet_row?: number | null;
          sheet_num?: string | null;
          email?: string;
          cc_email?: string | null;
          id_number?: string | null;
          first_name?: string;
          last_name?: string;
          course_raw?: string;
          course?: string;
          course_kind?: string;
          laptop_required?: boolean;
          track?: string | null;
          lodging?: string | null;
          lodging_paid?: string | null;
          private_room?: string | null;
          private_room_paid?: string | null;
          baby?: string | null;
          baby_lodging?: string | null;
          baby_lodging_paid?: string | null;
          sitter_morning?: string | null;
          sitter_morning_paid?: string | null;
          sitter_evening?: string | null;
          sitter_evening_paid?: string | null;
          laptop_own?: string | null;
          laptop_rental?: string | null;
          laptop_rental_paid?: string | null;
          cert_course?: string | null;
          role_sheet?: string | null;
          office_sheet?: string | null;
          company?: string | null;
          updated_personal?: boolean;
          hold_reason?: string | null;
          mail_status?: string | null;
          mail_sent_at?: string | null;
          mail_error?: string | null;
          mail_attempts?: number;
          prefill?: Json | null;
          answers?: Json | null;
          answered_at?: string | null;
          removed_at?: string | null;
          first_seen_at?: string;
          updated_at?: string;
          update_mail_status?: string | null;
          update_mail_sent_at?: string | null;
          update_mail_error?: string | null;
          update_mail_course?: string | null;
          update_mail_attempts?: number;
        };
        Relationships: [];
      };
      hc_preconf_settings: {
        Row: {
          id: number;
          enabled: boolean;
          running_since: string | null;
          last_run_at: string | null;
          last_run: Json | null;
          updated_at: string;
        };
        Insert: {
          id?: number;
          enabled?: boolean;
          running_since?: string | null;
          last_run_at?: string | null;
          last_run?: Json | null;
          updated_at?: string;
        };
        Update: {
          id?: number;
          enabled?: boolean;
          running_since?: string | null;
          last_run_at?: string | null;
          last_run?: Json | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      /** The per-course update mail's switch (22/11): once on, every participant of the course gets it once. */
      hc_preconf_course_updates: {
        Row: {
          course: string;
          enabled: boolean;
          enabled_at: string | null;
          updated_at: string;
        };
        Insert: {
          course: string;
          enabled?: boolean;
          enabled_at?: string | null;
          updated_at?: string;
        };
        Update: {
          course?: string;
          enabled?: boolean;
          enabled_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      /** A form draft kept on the server under her account (19/11) - the same snapshot the browser keeps. */
      form_drafts: {
        Row: {
          profile_id: string;
          key: string;
          data: Json;
          updated_at: string;
        };
        Insert: {
          profile_id: string;
          key: string;
          data: Json;
          updated_at?: string;
        };
        Update: {
          profile_id?: string;
          key?: string;
          data?: Json;
          updated_at?: string;
        };
        Relationships: [];
      };
      /** The public Hightecourse AI-course quiz (/ai-course): one row per email, updated as she answers (20/10). */
      ai_course_quiz_submissions: {
        Row: {
          id: string;
          email: string;
          first_name: string;
          last_name: string;
          signup_status: string;
          answers: Json;
          questions_done: number;
          score: number | null;
          recommendation: string | null;
          wants_placement: boolean | null;
          downloaded_syllabus: boolean;
          completed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          email: string;
          first_name: string;
          last_name: string;
          signup_status: string;
          answers?: Json;
          questions_done?: number;
          score?: number | null;
          recommendation?: string | null;
          wants_placement?: boolean | null;
          downloaded_syllabus?: boolean;
          completed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["ai_course_quiz_submissions"]["Insert"]>;
        Relationships: [];
      };
      /** Client-side failures reported by the AI-course quiz (window errors, the error boundary), for the Hightecourse admin (20/10). */
      ai_course_quiz_events: {
        Row: {
          id: string;
          kind: string;
          submission_id: string | null;
          step: string | null;
          message: string | null;
          digest: string | null;
          stack: string | null;
          user_agent: string | null;
          href: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          kind: string;
          submission_id?: string | null;
          step?: string | null;
          message?: string | null;
          digest?: string | null;
          stack?: string | null;
          user_agent?: string | null;
          href?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["ai_course_quiz_events"]["Insert"]>;
        Relationships: [];
      };
      /** One row per Nedarim transaction reported by Shufra's CallBack that looks like a course payment (9/10). */
      course_payments: {
        Row: {
          id: string;
          course_key: string;
          registration_id: string | null;
          transaction_id: string;
          amount_agorot: number | null;
          installments: number | null;
          first_installment_agorot: number | null;
          client_name: string | null;
          email: string | null;
          phone: string | null;
          groupe: string | null;
          comments: string | null;
          matched_by: string | null;
          status: string;
          raw: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          course_key?: string;
          registration_id?: string | null;
          transaction_id: string;
          amount_agorot?: number | null;
          installments?: number | null;
          first_installment_agorot?: number | null;
          client_name?: string | null;
          email?: string | null;
          phone?: string | null;
          groupe?: string | null;
          comments?: string | null;
          matched_by?: string | null;
          status?: string;
          raw?: Json | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["course_payments"]["Insert"]>;
        Relationships: [];
      };
      /** External course access: link + shared login per year cycle, password encrypted (11/10). */
      course_external_access: {
        Row: {
          id: string;
          course_id: string;
          label: string;
          url: string;
          username: string | null;
          password_enc: string | null;
          sort_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          course_id: string;
          label: string;
          url: string;
          username?: string | null;
          password_enc?: string | null;
          sort_order?: number;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["course_external_access"]["Insert"]>;
        Relationships: [];
      };
      /** One row per page view from the browser beacon (the owner, 11/10: "כמה נכנסו"). */
      page_views: {
        Row: {
          id: number;
          at: string;
          area: string;
          path: string;
          visitor: string;
          profile_id: string | null;
          referrer: string | null;
          utm_source: string | null;
          utm_campaign: string | null;
          device: string | null;
        };
        Insert: {
          id?: number;
          at?: string;
          area: string;
          path: string;
          visitor: string;
          profile_id?: string | null;
          referrer?: string | null;
          utm_source?: string | null;
          utm_campaign?: string | null;
          device?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["page_views"]["Insert"]>;
        Relationships: [];
      };
      /** המסע לאי השפיות (23/11): one run of the conference game - the rehearsal, the day. */
      sanity_events: {
        Row: {
          id: string;
          slug: string;
          name: string;
          circles: number;
          gender: "m" | "f";
          active: boolean;
          started_at: string | null;
          reset_at: string | null;
          hall_scene: "auto" | "map" | "focus" | "compare" | "race" | "stats" | "grand";
          focus_circle: number | null;
          compare: Json | null;
          reveal: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          name: string;
          circles?: number;
          gender?: "m" | "f";
          active?: boolean;
          started_at?: string | null;
          reset_at?: string | null;
          hall_scene?: "auto" | "map" | "focus" | "compare" | "race" | "stats" | "grand";
          focus_circle?: number | null;
          compare?: Json | null;
          reveal?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["sanity_events"]["Insert"]>;
        Relationships: [];
      };
      /** A circle's tablet: its token (the address), its whole game, and the snapshot the hall shows. */
      sanity_circles: {
        Row: {
          event_id: string;
          circle: number;
          token: string;
          version: number;
          state: Json | null;
          snapshot: Json | null;
          stage: number;
          finished: boolean;
          reset_at: string | null;
          history: Json;
          updated_at: string;
        };
        Insert: {
          event_id: string;
          circle: number;
          token?: string;
          version?: number;
          state?: Json | null;
          snapshot?: Json | null;
          stage?: number;
          finished?: boolean;
          reset_at?: string | null;
          history?: Json;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["sanity_circles"]["Insert"]>;
        Relationships: [];
      };
      /** Anonymous answers of the conference touch-screen questionnaire (/touch, 26.11). */
      hc_touch_answers: {
        Row: { session_id: string; q: number; a: number; created_at: string };
        Insert: { session_id: string; q: number; a: number; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["hc_touch_answers"]["Insert"]>;
        Relationships: [];
      };
      /** The owner's wording edits from the game's edit mode (26.11): text / screen / note rows, read by Claude. */
      sanity_text_edits: {
        Row: {
          key: string;
          kind: string;
          original: string | null;
          text: string | null;
          screen: string | null;
          updated_at: string;
        };
        Insert: {
          key: string;
          kind: string;
          original?: string | null;
          text?: string | null;
          screen?: string | null;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["sanity_text_edits"]["Insert"]>;
        Relationships: [];
      };
      /** The hidden creations of a circle: standing counts (the melody), the sentence (the song), the photo (the shape). */
      sanity_creations: {
        Row: {
          event_id: string;
          circle: number;
          standing: Json;
          sentence: string;
          quad: Json | null;
          photo_path: string | null;
          photo_at: string | null;
          updated_at: string;
        };
        Insert: {
          event_id: string;
          circle: number;
          standing?: Json;
          sentence?: string;
          quad?: Json | null;
          photo_path?: string | null;
          photo_at?: string | null;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["sanity_creations"]["Insert"]>;
        Relationships: [];
      };
    };
    Views: {
      /**
       * What one member may see about another (supabase/_community_v2.sql).
       * Deliberately narrow: no `status` and no `member_tier`, so nobody can
       * tell who pays. Read-only - the directory reads this, never `profiles`.
       */
      members_directory: {
        Row: {
          id: string;
          full_name: string;
          first_name: string | null;
          avatar_initials: string | null;
          specialization: string | null;
          region: string | null;
          role: UserRole;
          created_at: string;
          /** Really paying - activated paid / live sub / Nedarim payers list. */
          is_subscriber: boolean;
        };
        Relationships: [];
      };
    };
    Functions: {
      office_mail_link: { Args: Record<string, never>; Returns: number };
      /** The touch questionnaire's counts per question and answer - service-role only. */
      hc_touch_counts: { Args: Record<string, never>; Returns: { q: number; a: number; n: number }[] };
      /** Admin-only: payers on the external list with no auth account yet. */
      admin_unregistered_payers_count: { Args: Record<string, never>; Returns: number | null };
      is_admin: { Args: Record<string, never>; Returns: boolean };
      is_mentor: { Args: Record<string, never>; Returns: boolean };
      is_member: { Args: Record<string, never>; Returns: boolean };
      has_active_sub: { Args: Record<string, never>; Returns: boolean };
      bump_ai_key_usage: { Args: { p_key: string; p_error?: boolean }; Returns: undefined };
      in_conversation: { Args: { conv: string }; Returns: boolean };
      owns_interview: { Args: { sess: string }; Returns: boolean };
      /** Scale foundations (2026-08-29) - service-role only. */
      /** The true last message of each of these threads - one row per conversation (22/10). */
      conversation_last_messages: {
        Args: { p_ids: string[] };
        Returns: { conversation_id: string; sender_id: string; body: string; created_at: string; closer: boolean; dismissed: boolean }[];
      };
      /** "אין צורך במענה" on a thread (or undo) - by a participant (22/10). */
      set_reply_dismissed: {
        Args: { p_conversation: string; p_dismissed: boolean };
        Returns: undefined;
      };
      /** ⭐ an admin's ״לחזור אליה״ on one of her own threads (30/10); admins only. */
      set_chat_star: {
        Args: { p_conversation: string; p_starred: boolean };
        Returns: undefined;
      };
      /** How many of her threads end with the other side's word (22/10). */
      unanswered_conversation_count: {
        Args: { p_profile: string };
        Returns: number;
      };
      member_emails: {
        Args: { p_ids: string[] };
        Returns: { id: string; email: string | null }[];
      };
      business_partner_visit: {
        Args: { p_slug: string };
        Returns: undefined;
      };
      /** One locked activation per member - see 20261026130000 (26/10). */
      activate_subscription_row: {
        Args: {
          p_profile_id: string;
          p_plan: "monthly" | "annual";
          p_provider_sub_id: string | null;
          p_min_term_months: number;
          p_setup_only: boolean;
          p_grace_days: number;
          p_period_months: number;
        };
        Returns: string | null;
      };
      auth_user_id_by_email: { Args: { p_email: string }; Returns: string | null };
      /** Links email-keyed coordinator reviews to fresh signups (16/9). */
      link_coordinator_reviews: { Args: Record<string, never>; Returns: number };
      digest_unread_counts: {
        Args: Record<string, never>;
        Returns: { recipient: string; unread: number; senders: string[] }[];
      };
      job_app_counts: {
        Args: Record<string, never>;
        Returns: { job_id: string; total: number; new_count: number }[];
      };
      mentor_arena_counts: {
        Args: { p_ids: string[] };
        Returns: { mentor_id: string; answers: number; helpful: number }[];
      };
      mentor_answer_counts: {
        Args: { p_ids: string[] };
        Returns: { author_id: string; answers: number }[];
      };
      analytics_owner_totals: {
        Args: Record<string, never>;
        Returns: {
          owner_type: string;
          owner_id: string;
          opens: number;
          uniques: number;
          last_open: string | null;
        }[];
      };
      analytics_summary: {
        Args: Record<string, never>;
        Returns: { active_learners: number; total_opens: number }[];
      };
      /** Visits per area in a window, plus one '*' row for everything. */
      page_views_summary: {
        Args: { p_from: string; p_to: string };
        Returns: { area: string; views: number; visitors: number; members: number }[];
      };
      page_views_daily: {
        Args: { p_from: string; p_to: string };
        Returns: { day: string; area: string; views: number; visitors: number }[];
      };
      page_views_top_paths: {
        Args: { p_from: string; p_to: string; p_limit: number };
        Returns: { area: string; path: string; views: number; visitors: number }[];
      };
      /** Visits per logged-in member in a window (the report with names and emails, 11/10). */
      page_views_members: {
        Args: { p_from: string; p_to: string };
        Returns: { profile_id: string; views: number; first_at: string; last_at: string; areas: string }[];
      };
      match_answer_ids: {
        Args: { p_question: string; p_values: string[] };
        Returns: { profile_id: string }[];
      };
      match_answer_text: {
        Args: { p_question: string; p_needle: string };
        Returns: { profile_id: string }[];
      };
      search_juniors: {
        Args: { p_q: string; p_tech: string; p_min_years: number; p_limit?: number };
        Returns: {
          id: string;
          full_name: string;
          avatar_initials: string | null;
          specialization: string | null;
          years: number | null;
          tech: string[];
        }[];
      };
    };
    Enums: {
      user_role: UserRole;
      member_tier: MemberTier;
      profile_status: ProfileStatus;
      subscription_plan: SubscriptionPlan;
      subscription_status: SubscriptionStatus;
      payment_status: PaymentStatus;
      mentor_availability: MentorAvailability;
      field_type: FieldType;
      question_scope: QuestionScope;
      taxonomy_kind: TaxonomyKind;
      post_kind: PostKind;
      post_intent: PostIntent;
      post_status: PostStatus;
      reaction_kind: ReactionKind;
      report_target: ReportTarget;
      report_status: ReportStatus;
      job_source: JobSource;
      job_status: JobStatus;
      employment_type: EmploymentType;
      application_status: ApplicationStatus;
      enrollment_status: EnrollmentStatus;
      session_status: SessionStatus;
      cv_source: CvSource;
      interview_agent: InterviewAgent;
      interview_difficulty: InterviewDifficulty;
      interview_status: InterviewStatus;
      turn_role: TurnRole;
    };
    CompositeTypes: Record<never, never>;
  };
}

// Convenience row aliases
export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
export type FreelanceProject = Database["public"]["Tables"]["freelance_projects"]["Row"];
export type FreelanceProjectQuestion = Database["public"]["Tables"]["freelance_project_questions"]["Row"];
export type FreelanceApplication = Database["public"]["Tables"]["freelance_applications"]["Row"];
export type MemberSystem = Database["public"]["Tables"]["member_systems"]["Row"];
export type BusinessLead = Database["public"]["Tables"]["business_leads"]["Row"];
export type BusinessPartner = Database["public"]["Tables"]["business_partners"]["Row"];
export type Post = Database["public"]["Tables"]["posts"]["Row"];
export type ConfigQuestion = Database["public"]["Tables"]["config_questions"]["Row"];
export type ConfigTaxonomy = Database["public"]["Tables"]["config_taxonomies"]["Row"];
export type Article = Database["public"]["Tables"]["articles"]["Row"];
export type ProfileAnswer = Database["public"]["Tables"]["profile_answers"]["Row"];
export type Subscription = Database["public"]["Tables"]["subscriptions"]["Row"];
export type Job = Database["public"]["Tables"]["jobs"]["Row"];
export type Application = Database["public"]["Tables"]["applications"]["Row"];
export type Course = Database["public"]["Tables"]["courses"]["Row"];
export type Enrollment = Database["public"]["Tables"]["enrollments"]["Row"];
export type Recording = Database["public"]["Tables"]["recordings"]["Row"];
export type Session = Database["public"]["Tables"]["sessions"]["Row"];
export type Conversation = Database["public"]["Tables"]["conversations"]["Row"];
export type Message = Database["public"]["Tables"]["messages"]["Row"];
export type CvDocument = Database["public"]["Tables"]["cv_documents"]["Row"];
export type ContentLink = Database["public"]["Tables"]["content_links"]["Row"];
export type CourseUnit = Database["public"]["Tables"]["course_units"]["Row"];
export type ContentShare = Database["public"]["Tables"]["content_shares"]["Row"];
export type ContentView = Database["public"]["Tables"]["content_views"]["Row"];
export type ContentOpenStat = Database["public"]["Tables"]["content_open_stats"]["Row"];
