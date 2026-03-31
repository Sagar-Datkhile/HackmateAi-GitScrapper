-- HackMate AI - Supabase Schema Definition
-- This schema represents the migration from Firebase/Firestore to Supabase Postgres.

-- 1. Custom Types & Enums
CREATE TYPE user_type_enum AS ENUM ('student', 'hackathon_team', 'organizer', 'corporate_manager');
CREATE TYPE subscription_tier_enum AS ENUM ('free', 'student_pro', 'hackathon_free', 'hackathon_pro', 'organizer', 'corporate');
CREATE TYPE project_type_enum AS ENUM ('private', 'hackathon', 'corporate');
CREATE TYPE project_status_enum AS ENUM ('planning', 'active', 'completed', 'archived');
CREATE TYPE project_privacy_enum AS ENUM ('private', 'team', 'public');
CREATE TYPE task_effort_enum AS ENUM ('Low', 'Medium', 'High');
CREATE TYPE task_status_enum AS ENUM ('ToDo', 'InProgress', 'Done');
CREATE TYPE task_priority_enum AS ENUM ('Low', 'Medium', 'High', 'Critical');

-- 2. Users Table
-- Ties into Supabase Auth by referencing auth.users
CREATE TABLE IF NOT EXISTS public.users (
    id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
    uid UUID DEFAULT gen_random_uuid(), -- Legacy fallback
    email TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    photo_url TEXT,
    user_type user_type_enum DEFAULT 'student',
    subscription_tier subscription_tier_enum DEFAULT 'free',
    
    -- Profile JSON to store bio, skills, university, etc.
    profile JSONB DEFAULT '{"bio": "", "skills": []}'::jsonb,
    
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Teams Table
CREATE TABLE IF NOT EXISTS public.teams (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    lead_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
    project_id UUID, -- Back-reference if 1:1, usually Project has team_id
    hackathon_id UUID,
    max_size INTEGER DEFAULT 5,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Team Members Table (Many-to-Many)
CREATE TABLE IF NOT EXISTS public.team_members (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    team_id UUID REFERENCES public.teams(id) ON DELETE CASCADE,
    user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
    role TEXT DEFAULT 'member', -- lead, member, viewer
    permissions JSONB DEFAULT '{"canEditProject": true, "canManageMembers": false, "canAccessAI": true, "canExport": true}'::jsonb,
    joined_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(team_id, user_id)
);

-- 5. Hackathons Table
CREATE TABLE IF NOT EXISTS public.hackathons (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    organizer_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
    join_code TEXT UNIQUE,
    start_date TIMESTAMPTZ,
    end_date TIMESTAMPTZ,
    max_team_size INTEGER DEFAULT 4,
    is_active BOOLEAN DEFAULT TRUE,
    settings JSONB DEFAULT '{"allowPublicDemo": true, "requireJudgeApproval": false}'::jsonb,
    theme TEXT,
    prizes JSONB DEFAULT '[]'::jsonb,
    rules JSONB DEFAULT '[]'::jsonb,
    status TEXT DEFAULT 'upcoming',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Projects Table
CREATE TABLE IF NOT EXISTS public.projects (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    type project_type_enum DEFAULT 'private',
    status project_status_enum DEFAULT 'planning',
    privacy project_privacy_enum DEFAULT 'private',
    
    team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
    hackathon_id UUID REFERENCES public.hackathons(id) ON DELETE SET NULL,
    
    tech_stack JSONB DEFAULT '[]'::jsonb,
    category TEXT,
    
    demo_mode BOOLEAN DEFAULT FALSE,
    idea JSONB, -- problem_statement, target_users, features, etc.
    
    github_repo TEXT,
    demo_url TEXT,
    pitch_deck_url TEXT,
    github_access_token TEXT,
    github_connected BOOLEAN DEFAULT FALSE,
    github_last_sync TIMESTAMPTZ,
    
    due_date TIMESTAMPTZ,
    created_by UUID REFERENCES public.users(id),
    join_code TEXT UNIQUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. Tasks Table
CREATE TABLE IF NOT EXISTS public.tasks (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    
    effort task_effort_enum DEFAULT 'Medium',
    status task_status_enum DEFAULT 'ToDo',
    priority task_priority_enum DEFAULT 'Medium',
    
    assigned_to UUID REFERENCES public.users(id) ON DELETE SET NULL,
    time_spent INTEGER DEFAULT 0, -- minutes
    dependencies JSONB DEFAULT '[]'::jsonb, -- array of task IDs
    tags JSONB DEFAULT '[]'::jsonb,
    
    due_date TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. Milestones Table
CREATE TABLE IF NOT EXISTS public.milestones (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    deadline TIMESTAMPTZ,
    status TEXT DEFAULT 'upcoming', -- upcoming, active, completed, overdue
    type TEXT DEFAULT 'custom',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 9. Chat Messages Table
CREATE TABLE IF NOT EXISTS public.chat_messages (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE NOT NULL,
    sender_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
    sender_type TEXT DEFAULT 'user', -- 'user' or 'ai'
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 10. Shared Resources Table
CREATE TABLE IF NOT EXISTS public.shared_resources (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE NOT NULL,
    name TEXT NOT NULL,
    type TEXT, -- 'file', 'link', 'note', 'image', 'document'
    uploaded_by UUID REFERENCES public.users(id) ON DELETE CASCADE,
    url TEXT,
    content TEXT,
    size INTEGER,
    file_type TEXT,
    original_name TEXT,
    tags JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 11. Live Activities / Audit Log
CREATE TABLE IF NOT EXISTS public.live_activities (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
    type TEXT NOT NULL, -- 'task_update', 'file_upload', 'message', 'status_change', etc.
    description TEXT,
    metadata JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 12. Team Notifications
CREATE TABLE IF NOT EXISTS public.team_notifications (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES public.users(id) ON DELETE CASCADE NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    read BOOLEAN DEFAULT FALSE,
    action_url TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 13. AI Credits
CREATE TABLE IF NOT EXISTS public.ai_credits (
    user_id UUID REFERENCES public.users(id) ON DELETE CASCADE PRIMARY KEY,
    total_credits INTEGER DEFAULT 0,
    used_credits INTEGER DEFAULT 0,
    reset_date TIMESTAMPTZ,
    tier subscription_tier_enum DEFAULT 'free',
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 14. Invitations
CREATE TABLE IF NOT EXISTS public.invitations (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    team_id UUID REFERENCES public.teams(id) ON DELETE CASCADE NOT NULL,
    invited_by UUID REFERENCES public.users(id) ON DELETE CASCADE NOT NULL,
    invited_email TEXT NOT NULL,
    role TEXT DEFAULT 'member',
    status TEXT DEFAULT 'pending', -- pending, accepted, declined, expired
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

--------------------------------------------------------------------------------
-- ROW LEVEL SECURITY (RLS) POLICIES
--------------------------------------------------------------------------------

-- Enable RLS across all tables
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hackathons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shared_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_credits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;

-- users: Users can read and write only their own profiles
CREATE POLICY "Users can manage their own profile" ON public.users
    FOR ALL USING (auth.uid() = id);

-- teams: Read if you are a member, Write if you are the lead
CREATE POLICY "Team members can view teams" ON public.teams
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.team_members tm 
            WHERE tm.team_id = teams.id AND tm.user_id = auth.uid()
        )
        OR lead_id = auth.uid()
    );

CREATE POLICY "Team leads can insert/update teams" ON public.teams
    FOR ALL USING (lead_id = auth.uid());

-- team_members: Read all members in your teams
CREATE POLICY "Users can view members of their teams" ON public.team_members
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.teams t 
            WHERE t.id = team_members.team_id AND (t.lead_id = auth.uid() OR auth.uid() IN (SELECT user_id FROM public.team_members WHERE team_id = t.id))
        )
    );

-- projects: View if project is public OR you are in the linked team
CREATE POLICY "Projects visibility" ON public.projects
    FOR SELECT USING (
        privacy = 'public' 
        OR created_by = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.team_members tm
            WHERE tm.team_id = projects.team_id AND tm.user_id = auth.uid()
        )
    );

CREATE POLICY "Project manipulation" ON public.projects
    FOR ALL USING (
        created_by = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.team_members tm
            WHERE tm.team_id = projects.team_id AND tm.user_id = auth.uid()
        ) -- Assuming team members can also update for simplicity, can tighten later
    );

-- tasks: View & edit if you have access to the project
CREATE POLICY "Tasks visibility based on project access" ON public.tasks
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM public.projects p
            LEFT JOIN public.team_members tm ON p.team_id = tm.team_id
            WHERE p.id = tasks.project_id
            AND (p.created_by = auth.uid() OR p.privacy = 'public' OR tm.user_id = auth.uid())
        )
    );

-- And similar patterns for milestones, chat_messages, shared_resources, etc.
-- Fallback policy for ease of local development (Optional - Uncomment to bypass RLS during prototyping)
/*
CREATE POLICY "Bypass RLS" ON public.users FOR ALL USING (true);
CREATE POLICY "Bypass RLS" ON public.teams FOR ALL USING (true);
CREATE POLICY "Bypass RLS" ON public.projects FOR ALL USING (true);
CREATE POLICY "Bypass RLS" ON public.tasks FOR ALL USING (true);
*/

-- -----------------------------------------------------------------------------
-- TRIGGERS
-- -----------------------------------------------------------------------------
-- Automatically update "updated_at" timestamps
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();
CREATE TRIGGER update_projects_updated_at BEFORE UPDATE ON public.projects FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();
CREATE TRIGGER update_tasks_updated_at BEFORE UPDATE ON public.tasks FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();
CREATE TRIGGER update_teams_updated_at BEFORE UPDATE ON public.teams FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();

-- 15. GitHub Reports
CREATE TABLE IF NOT EXISTS public.github_reports (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE NOT NULL,
    repo_url TEXT NOT NULL,
    certificate_id TEXT UNIQUE NOT NULL,
    file_hash TEXT UNIQUE NOT NULL,
    content_hash TEXT NOT NULL,
    pdf_url TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- RLS for github_reports
ALTER TABLE public.github_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "GitHub reports visibility based on project access" ON public.github_reports
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.projects p
            LEFT JOIN public.team_members tm ON p.team_id = tm.team_id
            WHERE p.id = github_reports.project_id
            AND (p.created_by = auth.uid() OR p.privacy = 'public' OR tm.user_id = auth.uid())
        )
    );

CREATE POLICY "GitHub reports manipulation by team members" ON public.github_reports
    FOR INSERT WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.projects p
            LEFT JOIN public.team_members tm ON p.team_id = tm.team_id
            WHERE p.id = project_id
            AND (p.created_by = auth.uid() OR tm.user_id = auth.uid())
        )
    );
