import { supabase } from '../supabase';
import { Project, Team, User, ProjectType } from '../types';

export class ProjectService {
  async createProject(data: {
    name: string;
    description: string;
    type: ProjectType;
    techStack: string[];
    category?: string;
    privacy: 'private' | 'team' | 'public';
    teamId: string;
    hackathonId?: string;
    dueDate?: Date;
  }): Promise<string> {
    const projectData = {
      ...data,
      status: 'planning',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      dueDate: data.dueDate ? data.dueDate.toISOString() : undefined
    };

    const { data: createdData, error } = await supabase.from('projects').insert(projectData).select().single();
    if (error) throw error;
    return createdData.id;
  }

  async getProject(projectId: string): Promise<Project | null> {
    const { data: docSnap, error } = await supabase.from('projects').select('*').eq('id', projectId).single();

    if (docSnap && !error) {
      return {
        ...docSnap,
        createdAt: new Date(docSnap.createdAt),
        updatedAt: new Date(docSnap.updatedAt),
        dueDate: docSnap.dueDate ? new Date(docSnap.dueDate) : undefined,
      } as Project;
    }

    return null;
  }

  async getUserProjects(userId: string): Promise<Project[]> {
    try {
      // Find all teams this user is a member of
      const { data: teamsData, error: teamsError } = await supabase.from('teams').select('*');
      if (teamsError) throw teamsError;
      
      const userTeams = (teamsData || []).filter(doc => {
        const team = doc as Team;
        return team.members && team.members.some(member => member.userId === userId);
      });
      
      const teamIds = userTeams.map(doc => doc.id);

      if (teamIds.length === 0) return [];

      const { data: projectsData, error } = await supabase.from('projects').select('*').in('teamId', teamIds);
      if (error) throw error;

      const projects = (projectsData || []).map(doc => ({
        ...doc,
        createdAt: doc.createdAt ? new Date(doc.createdAt) : new Date(),
        updatedAt: doc.updatedAt ? new Date(doc.updatedAt) : new Date(),
        dueDate: doc.dueDate ? new Date(doc.dueDate) : undefined,
      })) as Project[];

      return projects.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
    } catch (error) {
      console.error('Error fetching user projects:', error);
      return [];
    }
  }

  async updateProject(projectId: string, updates: Partial<Project>): Promise<void> {
    const cleanUpdates = { ...updates, updatedAt: new Date().toISOString() };
    if (updates.dueDate) cleanUpdates.dueDate = updates.dueDate.toISOString() as any;
    if (updates.createdAt) cleanUpdates.createdAt = updates.createdAt.toISOString() as any;
    
    await supabase.from('projects').update(cleanUpdates).eq('id', projectId);
  }

  async deleteProject(projectId: string): Promise<void> {
    await supabase.from('projects').delete().eq('id', projectId);
  }

  async getHackathonProjects(hackathonId: string): Promise<Project[]> {
    try {
      const { data: projectsSnap, error } = await supabase.from('projects').select('*').eq('hackathonId', hackathonId);
      if (error) throw error;

      const projects = (projectsSnap || []).map(doc => ({
        ...doc,
        createdAt: doc.createdAt ? new Date(doc.createdAt) : new Date(),
        updatedAt: doc.updatedAt ? new Date(doc.updatedAt) : new Date(),
        dueDate: doc.dueDate ? new Date(doc.dueDate) : undefined,
      })) as Project[];

      return projects.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
    } catch (error) {
      console.error('Error fetching hackathon projects:', error);
      return [];
    }
  }
}