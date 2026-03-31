import { supabase } from '../supabase';
import { Team, TeamMember, TeamRole, Invitation } from '../types';
import { DEFAULT_TEAM_PERMISSIONS } from '../constants';

export class TeamService {
  async createTeam(data: {
    name: string;
    description?: string;
    leadId: string;
    maxSize: number;
    projectId?: string;
    hackathonId?: string;
  }): Promise<string> {
    const teamData = {
      ...data,
      members: [{
        userId: data.leadId,
        role: 'lead' as TeamRole,
        joinedAt: new Date().toISOString(),
        permissions: DEFAULT_TEAM_PERMISSIONS.lead,
      }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const { data: createdData, error } = await supabase.from('teams').insert(teamData).select().single();
    if (error) throw error;
    return createdData.id;
  }

  async getTeam(teamId: string): Promise<Team | null> {
    const { data: docSnap, error } = await supabase.from('teams').select('*').eq('id', teamId).single();

    if (docSnap && !error) {
      return {
        ...docSnap,
        createdAt: docSnap.createdAt ? new Date(docSnap.createdAt) : new Date(),
        updatedAt: docSnap.updatedAt ? new Date(docSnap.updatedAt) : new Date(),
      } as Team;
    }
    return null;
  }

  async getUserTeams(userId: string): Promise<Team[]> {
    try {
      const { data: teamsSnap, error } = await supabase.from('teams').select('*');
      if (error) throw error;

      const userTeams = (teamsSnap || []).filter(doc => {
        const team = doc as Team;
        return team.members && team.members.some(member => member.userId === userId);
      });

      return userTeams.map(doc => ({
        ...doc,
        createdAt: doc.createdAt ? new Date(doc.createdAt) : new Date(),
        updatedAt: doc.updatedAt ? new Date(doc.updatedAt) : new Date(),
      })) as Team[];
    } catch (error) {
      console.error('Error fetching user teams:', error);
      return [];
    }
  }

  async addTeamMember(teamId: string, member: TeamMember): Promise<void> {
    const team = await this.getTeam(teamId);
    if (!team) throw new Error('Team not found');
    
    // Convert member joinedAt to string for storage if needed, or structured JSON
    const updatedMembers = [...(team.members || []), member];

    await supabase.from('teams').update({
      members: updatedMembers,
      updatedAt: new Date().toISOString()
    }).eq('id', teamId);
  }

  async removeTeamMember(teamId: string, userId: string): Promise<void> {
    const team = await this.getTeam(teamId);
    if (!team) throw new Error('Team not found');

    const updatedMembers = team.members.filter(member => member.userId !== userId);

    await supabase.from('teams').update({
      members: updatedMembers,
      updatedAt: new Date().toISOString()
    }).eq('id', teamId);
  }

  async updateTeamMemberRole(teamId: string, userId: string, role: TeamRole): Promise<void> {
    const team = await this.getTeam(teamId);
    if (!team) throw new Error('Team not found');

    const updatedMembers = team.members.map(member => 
      member.userId === userId 
        ? { ...member, role, permissions: DEFAULT_TEAM_PERMISSIONS[role] }
        : member
    );

    await supabase.from('teams').update({
      members: updatedMembers,
      updatedAt: new Date().toISOString()
    }).eq('id', teamId);
  }

  async inviteToTeam(data: {
    teamId: string;
    invitedBy: string;
    invitedEmail: string;
    role: TeamRole;
  }): Promise<string> {
    const invitationData = {
      ...data,
      status: 'pending',
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      createdAt: new Date().toISOString(),
    };

    const { data: docSnap, error } = await supabase.from('invitations').insert(invitationData).select().single();
    if (error) throw error;
    return docSnap.id;
  }

  async getTeamInvitations(teamId: string): Promise<Invitation[]> {
    try {
      const { data: invitationsSnap, error } = await supabase.from('invitations').select('*')
        .eq('teamId', teamId)
        .eq('status', 'pending');
        
      if (error) throw error;

      const invitations = (invitationsSnap || []).map(doc => ({
        ...doc,
        expiresAt: doc.expiresAt ? new Date(doc.expiresAt) : new Date(),
        createdAt: doc.createdAt ? new Date(doc.createdAt) : new Date(),
      })) as Invitation[];

      return invitations.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    } catch (error) {
      console.error('Error fetching team invitations:', error);
      return [];
    }
  }

  async getUserInvitations(userEmail: string): Promise<Invitation[]> {
    try {
      const { data: invitationsSnap, error } = await supabase.from('invitations').select('*')
        .eq('invitedEmail', userEmail)
        .eq('status', 'pending');
        
      if (error) throw error;

      const invitations = (invitationsSnap || []).map(doc => ({
        ...doc,
        expiresAt: doc.expiresAt ? new Date(doc.expiresAt) : new Date(),
        createdAt: doc.createdAt ? new Date(doc.createdAt) : new Date(),
      })) as Invitation[];

      return invitations.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    } catch (error) {
      console.error('Error fetching user invitations:', error);
      return [];
    }
  }

  async acceptInvitation(invitationId: string, userId: string): Promise<void> {
    const invitation = await this.getInvitation(invitationId);
    if (!invitation) throw new Error('Invitation not found');

    const newMember: TeamMember = {
      userId,
      role: invitation.role,
      joinedAt: new Date(),
      permissions: DEFAULT_TEAM_PERMISSIONS[invitation.role],
    };

    await this.addTeamMember(invitation.teamId, newMember);

    await supabase.from('invitations').update({ status: 'accepted' }).eq('id', invitationId);
  }

  async declineInvitation(invitationId: string): Promise<void> {
    await supabase.from('invitations').update({ status: 'declined' }).eq('id', invitationId);
  }

  private async getInvitation(invitationId: string): Promise<Invitation | null> {
    const { data: docSnap, error } = await supabase.from('invitations').select('*').eq('id', invitationId).single();
    if (docSnap && !error) {
      return {
        ...docSnap,
        expiresAt: docSnap.expiresAt ? new Date(docSnap.expiresAt) : new Date(),
        createdAt: docSnap.createdAt ? new Date(docSnap.createdAt) : new Date(),
      } as Invitation;
    }
    return null;
  }

  async joinTeamByCode(joinCode: string, userId: string): Promise<string> {
    const { data: hackathonsSnap } = await supabase.from('hackathons').select('*').eq('joinCode', joinCode);
    if (!hackathonsSnap || hackathonsSnap.length === 0) {
      throw new Error('Invalid join code');
    }

    const hackathon = hackathonsSnap[0];
    
    const teamId = await this.createTeam({
      name: `Team ${userId.slice(0, 6)}`,
      description: `Team for ${hackathon.name}`,
      leadId: userId,
      maxSize: hackathon.maxTeamSize || 6,
      hackathonId: hackathon.id,
    });

    return teamId;
  }
}