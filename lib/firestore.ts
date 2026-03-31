import { supabase } from './supabase'
import type { Project, Task, ChatMessage, ProjectMember, SharedResource, LiveActivity, TeamNotification, Milestone, HackathonEvent } from "./types"

function generateJoinCode(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
  let code = ""
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return code
}

// Projects
export interface CreateProjectParams {
  name: string;
  duration: "24h" | "48h";
  userId: string;
  techStack?: string[];
  category?: string;
  privacy?: "private" | "team" | "public";
}

export async function createProject(
  nameOrParams: string | CreateProjectParams, 
  duration?: "24h" | "48h", 
  userId?: string
): Promise<string> {
  const projectData: any = {};
  if (typeof nameOrParams === 'string') {
    projectData.name = nameOrParams;
    projectData.duration = duration;
    projectData.created_by = userId;
    projectData.members = [userId];
    projectData.join_code = generateJoinCode();
    projectData.demo_mode = false;
    projectData.status = "planning";
  } else {
    projectData.name = nameOrParams.name;
    projectData.duration = nameOrParams.duration;
    projectData.created_by = nameOrParams.userId;
    projectData.members = [nameOrParams.userId];
    projectData.join_code = generateJoinCode();
    projectData.demo_mode = false;
    projectData.status = "planning";
    projectData.techStack = nameOrParams.techStack || [];
    projectData.category = nameOrParams.category || "General";
    projectData.privacy = nameOrParams.privacy || "private";
  }
  projectData.created_at = new Date().toISOString();

  const { data, error } = await supabase.from('projects').insert(projectData).select().single()
  if (error || !data) return '';

  const id = data.id || data.project_id;
  const uid = typeof nameOrParams === 'string' ? userId! : nameOrParams.userId;

  await supabase.from('project_roles').insert({
    id: `${id}_${uid}`,
    project_id: id,
    user_id: uid,
    role: "admin",
  })

  createDefaultMilestones(id, projectData.duration).catch(() => {})
  return id
}

export async function getProject(projectId: string): Promise<Project | null> {
  const { data, error } = await supabase.from('projects').select('*').eq('id', projectId).single()
  if (error || !data) return null;
  return {
    ...data,
    id: data.id || data.project_id,
    createdAt: data.created_at ? new Date(data.created_at) : new Date(),
  } as Project;
}

export async function getUserProjects(userId: string): Promise<Project[]> {
  const { data, error } = await supabase.from('projects').select('*')
  if (error || !data) return [];
  const projects = data.filter(doc => (doc.members || []).includes(userId)).map(doc => ({
    ...doc,
    id: doc.id || doc.project_id,
    createdAt: (doc as any).created_at ? new Date((doc as any).created_at) : new Date(),
  })) as Project[]
  return projects.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
}

export async function joinProjectByCode(joinCode: string, userId: string): Promise<string | null> {
  const { data, error } = await supabase.from('projects').select('*').eq('join_code', joinCode)
  if (error || !data || data.length === 0) return null;
  
  const project = data[0];
  const id = project.id || project.project_id;
  
  await supabase.from('projects').update({
    members: [...(project.members || []), userId]
  }).eq('id', id);

  await supabase.from('project_roles').insert({
    id: `${id}_${userId}`,
    project_id: id,
    user_id: userId,
    role: "member",
  })
  return id;
}

export async function updateProjectIdea(projectId: string, idea: Project["idea"]): Promise<void> {
  await supabase.from('projects').update({ idea }).eq('id', projectId)
}

export async function toggleDemoMode(projectId: string, enabled: boolean): Promise<void> {
  await supabase.from('projects').update({ demo_mode: enabled }).eq('id', projectId)
}

export async function updateDemoMode(projectId: string, enabled: boolean): Promise<void> {
  await supabase.from('projects').update({ demo_mode: enabled }).eq('id', projectId)
}

export async function updateProjectUrls(projectId: string, urls: { github_repo?: string; demo_url?: string; pitch_deck_url?: string }): Promise<void> {
  await supabase.from('projects').update(urls).eq('id', projectId)
}

export async function updateProjectStatus(projectId: string, status: Project["status"]): Promise<void> {
  await supabase.from('projects').update({ status }).eq('id', projectId)
}

export async function deleteProject(projectId: string): Promise<void> {
  await supabase.from('tasks').delete().eq('project_id', projectId);
  await supabase.from('messages').delete().eq('project_id', projectId);
  await supabase.from('projects').delete().eq('id', projectId);
}

export async function archiveProject(projectId: string): Promise<void> {
  await supabase.from('projects').update({ status: "archived" }).eq('id', projectId)
}

export async function restoreProject(projectId: string): Promise<void> {
  await supabase.from('projects').update({ status: "active" }).eq('id', projectId)
}

export function subscribeToProject(projectId: string, callback: (project: Project | null) => void) {
  let initialLoaded = false;
  getProject(projectId).then(proj => {
      initialLoaded = true;
      callback(proj);
  });
  
  const channel = supabase.channel(`projects:${projectId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'projects', filter: `id=eq.${projectId}` }, payload => {
        if (!initialLoaded) return;
        callback({
           ...payload.new as any,
           createdAt: (payload.new as any).created_at ? new Date((payload.new as any).created_at) : new Date(),
        } as Project)
    })
    .subscribe()
    
  return () => { supabase.removeChannel(channel) }
}

export async function createTask(task: Omit<Task, "task_id" | "last_updated">): Promise<string> {
  const t = { ...task, last_updated: new Date().toISOString() }
  const { data } = await supabase.from('tasks').insert(t).select().single()
  return data?.id || '';
}

export async function addTask(task: Omit<Task, "task_id" | "last_updated">): Promise<Task | null> {
  const t = { 
      ...task, 
      last_updated: new Date().toISOString(),
      created_at: new Date().toISOString(),
      priority: task.priority || "Medium",
      time_spent: 0,
      dependencies: [],
      tags: []
  }
  const { data, error } = await supabase.from('tasks').insert(t).select().single()
  if (error) return null;
  return { ...data, last_updated: new Date(data.last_updated), created_at: new Date(data.created_at) } as Task;
}

export async function createTasks(tasks: Omit<Task, "task_id" | "last_updated">[]): Promise<void> {
  const batch = tasks.map(t => ({ ...t, last_updated: new Date().toISOString() }))
  await supabase.from('tasks').insert(batch)
}

export async function updateTask(taskId: string, updates: Partial<Task>): Promise<void> {
  const u = { ...updates, last_updated: new Date().toISOString() }
  await supabase.from('tasks').update(u).eq('id', taskId)
}

export async function deleteTask(taskId: string): Promise<void> {
  await supabase.from('tasks').delete().eq('id', taskId)
}

export function subscribeToTasks(projectId: string, callback: (tasks: Task[]) => void, maxResults = 50) {
  const load = async () => {
      const { data } = await supabase.from('tasks').select('*').eq('project_id', projectId).order('last_updated', { ascending: false }).limit(maxResults);
      if (data) {
          callback(data.map(d => ({ ...d, last_updated: new Date(d.last_updated) } as Task)))
      }
  }
  load();

  const channel = supabase.channel(`tasks:${projectId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks', filter: `project_id=eq.${projectId}` }, load)
    .subscribe()
    
  return () => { supabase.removeChannel(channel) }
}

export async function sendMessage(message: Omit<ChatMessage, "message_id" | "timestamp">): Promise<string> {
  const msg = { ...message, timestamp: new Date().toISOString() }
  const { data } = await supabase.from('messages').insert(msg).select().single()
  return data?.id || '';
}

export function subscribeToMessages(projectId: string, callback: (messages: ChatMessage[]) => void, maxResults = 100) {
  const load = async () => {
      const { data } = await supabase.from('messages').select('*').eq('project_id', projectId).order('timestamp', { ascending: false }).limit(maxResults);
      if (data) {
          data.reverse()
          callback(data.map(d => ({ ...d, timestamp: new Date(d.timestamp) } as ChatMessage)))
      }
  }
  load();

  const channel = supabase.channel(`messages:${projectId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `project_id=eq.${projectId}` }, load)
    .subscribe()
    
  return () => { supabase.removeChannel(channel) }
}

export async function getProjectMembers(memberIds: string[]): Promise<ProjectMember[]> {
  if (!memberIds || memberIds.length === 0) return [];
  const { data } = await supabase.from('users').select('*').in('id', memberIds)
  return data as ProjectMember[] || []
}

export async function getUserRole(projectId: string, userId: string): Promise<"admin" | "member" | "viewer"> {
  const { data } = await supabase.from('project_roles').select('*').eq('id', `${projectId}_${userId}`).single()
  return data?.role || 'viewer'
}

export function subscribeToProjectMembers(memberIds: string[], callback: (members: ProjectMember[]) => void) {
  if (memberIds.length === 0) { callback([]); return () => {} }
  const load = async () => {
      const { data } = await supabase.from('users').select('*').in('id', memberIds)
      if (data) callback(data as ProjectMember[])
  }
  load();
  return () => {}
}

export async function createMilestone(milestone: Omit<Milestone, "milestone_id" | "created_at">): Promise<string> {
  const ms = { ...milestone, created_at: new Date().toISOString() }
  const { data } = await supabase.from('milestones').insert(ms).select().single()
  return data?.id || ''
}

export async function updateMilestone(milestoneId: string, updates: Partial<Milestone>): Promise<void> {
  await supabase.from('milestones').update(updates).eq('id', milestoneId)
}

export async function deleteMilestone(milestoneId: string): Promise<void> {
  await supabase.from('milestones').delete().eq('id', milestoneId)
}

export function subscribeToMilestones(projectId: string, callback: (milestones: Milestone[]) => void) {
  const load = async () => {
      const { data } = await supabase.from('milestones').select('*').eq('project_id', projectId);
      if (data) {
          const m = data.map(d => ({ ...d, deadline: new Date(d.deadline), created_at: new Date(d.created_at) } as Milestone))
          m.sort((a,b) => a.deadline.getTime() - b.deadline.getTime());
          callback(m)
      }
  }
  load();
  
  const channel = supabase.channel(`milestones:${projectId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'milestones', filter: `project_id=eq.${projectId}` }, load)
    .subscribe()
    
  return () => { supabase.removeChannel(channel) }
}

export async function createDefaultMilestones(projectId: string, duration: "24h" | "48h"): Promise<void> {
  const now = new Date()
  const durationHours = duration === "24h" ? 24 : 48
  const milestones = [
    {
      name: "Idea Finalization",
      description: "Complete idea analysis and feature planning",
      type: "idea_submission" as const,
      deadline: new Date(now.getTime() + (durationHours * 0.2) * 60 * 60 * 1000).toISOString(),
    },
    {
      name: "Prototype Development",
      description: "Build working prototype with core features",
      type: "prototype" as const,
      deadline: new Date(now.getTime() + (durationHours * 0.7) * 60 * 60 * 1000).toISOString(),
    },
    {
      name: "Final Presentation",
      description: "Complete project and prepare final presentation",
      type: "final_presentation" as const,
      deadline: new Date(now.getTime() + durationHours * 60 * 60 * 1000).toISOString(),
    },
  ]
  const batch = milestones.map(m => ({ ...m, project_id: projectId, status: 'upcoming', created_at: now.toISOString() }))
  await supabase.from('milestones').insert(batch)
}

export async function uploadResource(resource: Omit<SharedResource, "resource_id" | "created_at">): Promise<string> {
  const clean = { ...resource, created_at: new Date().toISOString() }
  const { data } = await supabase.from('shared_resources').insert(clean).select().single()
  return data?.id || '';
}

export async function getProjectResources(projectId: string): Promise<SharedResource[]> {
  const { data } = await supabase.from('shared_resources').select('*').eq('project_id', projectId)
  if (!data) return [];
  return data.map(d => ({ ...d, created_at: new Date(d.created_at) } as SharedResource))
}

export function subscribeToResources(projectId: string, callback: (resources: SharedResource[]) => void) {
  const load = async () => {
      callback(await getProjectResources(projectId))
  }
  load();
  
  const channel = supabase.channel(`resources:${projectId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'shared_resources', filter: `project_id=eq.${projectId}` }, load)
    .subscribe()
    
  return () => { supabase.removeChannel(channel) }
}

export async function addActivity(activity: Omit<LiveActivity, "activity_id" | "timestamp">): Promise<void> {
  const clean = { ...activity, timestamp: new Date().toISOString() }
  await supabase.from('live_activities').insert(clean)
}

export function subscribeToActivities(projectId: string, callback: (activities: LiveActivity[]) => void) {
  const load = async () => {
      const { data } = await supabase.from('live_activities').select('*').eq('project_id', projectId).order('timestamp', { ascending: false }).limit(50);
      if (data) {
          callback(data.map(d => ({ ...d, timestamp: new Date(d.timestamp) } as LiveActivity)))
      }
  }
  load()
  const channel = supabase.channel(`activities:${projectId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'live_activities', filter: `project_id=eq.${projectId}` }, load)
    .subscribe()
  return () => { supabase.removeChannel(channel) }
}

export async function createNotification(notification: Omit<TeamNotification, "notification_id" | "created_at">): Promise<void> {
  const n = { ...notification, created_at: new Date().toISOString() }
  await supabase.from('team_notifications').insert(n)
}

export function subscribeToNotifications(projectId: string, userId: string, callback: (notifications: TeamNotification[]) => void) {
  const load = async () => {
      const { data } = await supabase.from('team_notifications').select('*').eq('project_id', projectId).eq('user_id', userId).order('created_at', { ascending: false });
      if (data) {
          callback(data.map(d => ({ ...d, created_at: new Date(d.created_at) } as TeamNotification)))
      }
  }
  load()
  const channel = supabase.channel(`notifications:${projectId}_${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'team_notifications', filter: `project_id=eq.${projectId}` }, load) // Supabase realtime filter only supports one equaltiy
    .subscribe()
  return () => { supabase.removeChannel(channel) }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  await supabase.from('team_notifications').update({ read: true }).eq('id', notificationId)
}

export async function deleteResource(resourceId: string): Promise<void> {
  await supabase.from('shared_resources').delete().eq('id', resourceId)
}

export async function removeMemberFromProject(projectId: string, userId: string): Promise<void> {
  const { data } = await supabase.from('projects').select('*').eq('id', projectId).single()
  if (data) {
      const m = data.members.filter((id: string) => id !== userId);
      await supabase.from('projects').update({ members: m }).eq('id', projectId);
  }
  await supabase.from('project_roles').delete().eq('id', `${projectId}_${userId}`)
}

export async function createHackathon(data: any): Promise<string> {
   const d = { ...data, created_at: new Date().toISOString() };
   const { data: ret } = await supabase.from('hackathons').insert(d).select().single()
   return ret?.id || '';
}

export async function getOrganizerHackathons(organizerId: string): Promise<any[]> {
    const { data } = await supabase.from('hackathons').select('*').eq('organizer_id', organizerId)
    return data || [];
}

export async function getHackathonTeams(hackathonId: string): Promise<any[]> {
    const { data } = await supabase.from('teams').select('*').eq('hackathonId', hackathonId)
    return data || [];
}

export async function getHackathonStats(hackathonId: string): Promise<any> {
    return {
       totalTeams: 0,
       totalParticipants: 0,
       projectsSubmitted: 0
    }
}