'use client';

import { useState } from 'react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Github, Search, Loader2, AlertCircle, Users, GitCommit,
  Code, Activity, Trophy, Star, Award, Download, ShieldCheck,
  ShieldX, ArrowLeft, BarChart3,
} from 'lucide-react';
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer,
} from 'recharts';
import { generateReportHTML } from '@/lib/gitscrapper-report-template';

// ─── Types ────────────────────────────────────────────────────────────────────
interface Contributor {
  login: string;
  avatar_url: string;
  commits: number;
  linesAdded: number;
  linesDeleted: number;
  score: number;
  weeks?: any[];
}

interface RepoData {
  summary: {
    totalContributors: number;
    totalCommits: number;
    totalLinesAdded: number;
    totalLinesDeleted: number;
  };
  contributors: Contributor[];
  commitsByDate: { date: string; commits: number }[];
  owner: string;
  repo: string;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function AnalyticsCards({ summary }: { summary: RepoData['summary'] }) {
  const cards = [
    { label: 'Contributors', value: summary.totalContributors, icon: <Users className="h-4 w-4 text-blue-500" />, color: 'bg-blue-50 dark:bg-blue-950' },
    { label: 'Total Commits', value: summary.totalCommits, icon: <GitCommit className="h-4 w-4 text-emerald-500" />, color: 'bg-emerald-50 dark:bg-emerald-950' },
    { label: 'Lines Added', value: `+${summary.totalLinesAdded.toLocaleString()}`, icon: <Code className="h-4 w-4 text-violet-500" />, color: 'bg-violet-50 dark:bg-violet-950' },
    { label: 'Lines Deleted', value: `-${summary.totalLinesDeleted.toLocaleString()}`, icon: <Activity className="h-4 w-4 text-red-500" />, color: 'bg-red-50 dark:bg-red-950' },
  ];
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      {cards.map((c, i) => (
        <div key={i} className={`rounded-lg p-3 flex items-center gap-3 ${c.color}`}>
          <div className="shrink-0">{c.icon}</div>
          <div>
            <p className="text-xs text-muted-foreground">{c.label}</p>
            <p className="font-bold text-sm">{c.value}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function CommitChart({ data }: { data: { date: string; commits: number }[] }) {
  if (!data.length) return null;
  return (
    <div className="rounded-lg border p-4">
      <p className="text-sm font-medium mb-3">Commit Activity</p>
      <ResponsiveContainer width="100%" height={160}>
        <AreaChart data={data}>
          <defs>
            <linearGradient id="cg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
              <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
          <XAxis dataKey="date" tick={{ fontSize: 10 }} tickLine={false} />
          <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
          <Tooltip />
          <Area type="monotone" dataKey="commits" stroke="#3b82f6" strokeWidth={2} fill="url(#cg)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function CommitsBarChart({ contributors }: { contributors: Contributor[] }) {
  const top5 = contributors.slice(0, 5).map(c => ({ name: c.login, commits: c.commits }));
  return (
    <div className="rounded-lg border p-4">
      <p className="text-sm font-medium mb-3">Commits by User</p>
      <ResponsiveContainer width="100%" height={160}>
        <BarChart data={top5} layout="vertical">
          <CartesianGrid strokeDasharray="3 3" horizontal vertical={false} stroke="var(--border)" />
          <XAxis type="number" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
          <YAxis dataKey="name" type="category" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={70} />
          <Tooltip />
          <Bar dataKey="commits" fill="#3b82f6" radius={[0, 4, 4, 0]} barSize={14} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <Trophy className="h-4 w-4 text-yellow-500" />;
  if (rank === 2) return <Star className="h-4 w-4 text-slate-400" />;
  if (rank === 3) return <Award className="h-4 w-4 text-amber-600" />;
  return <span className="text-xs text-muted-foreground font-mono">#{rank}</span>;
}

function Leaderboard({
  contributors, owner, repo, summary, onVerify,
}: {
  contributors: Contributor[];
  owner: string;
  repo: string;
  summary: RepoData['summary'];
  onVerify: (certId: string) => void;
}) {
  const [downloading, setDownloading] = useState<string | null>(null);

  const handleDownload = async (contributor: Contributor, rank: number) => {
    setDownloading(contributor.login);
    try {
      const res = await fetch('/api/gitscrapper/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          owner, repo, contributor,
          totalCommits: summary.totalCommits,
          totalContributors: summary.totalContributors,
          rank,
        }),
      });
      const meta = await res.json();
      if (!res.ok) throw new Error(meta.message);

      // Generate PDF client-side using html2pdf.js
      const html = generateReportHTML(
        contributor,
        { owner, repo, summary: { totalCommits: meta.totalCommits, totalContributors: meta.totalContributors } },
        rank,
        meta.certId,
        meta.certHash,
        meta.generatedAt,
      );

      const html2pdf = (await import('html2pdf.js')).default;
      const container = document.createElement('div');
      container.innerHTML = html;
      document.body.appendChild(container);

      await html2pdf()
        .set({ margin: 0, filename: `report_${contributor.login}_${meta.certId}.pdf`, html2canvas: { scale: 2 }, jsPDF: { format: 'a4' } })
        .from(container)
        .save();

      document.body.removeChild(container);
      onVerify(meta.certId);
    } catch (err: any) {
      alert('Failed to generate report: ' + err.message);
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="rounded-lg border overflow-hidden">
      <div className="px-4 py-3 border-b bg-muted/30">
        <p className="font-semibold text-sm">Contributor Leaderboard</p>
      </div>
      <div className="divide-y max-h-72 overflow-y-auto">
        {contributors.map((c, i) => {
          const rank = i + 1;
          const pct = ((c.commits / (summary.totalCommits || 1)) * 100).toFixed(1);
          return (
            <div key={c.login} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/20 transition-colors">
              <div className="w-6 flex justify-center shrink-0"><RankBadge rank={rank} /></div>
              <img src={c.avatar_url} alt={c.login} className="h-8 w-8 rounded-full shrink-0" onError={e => (e.currentTarget.src = `https://ui-avatars.com/api/?name=${c.login}`)} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{c.login}</p>
                <p className="text-xs text-muted-foreground">{c.commits} commits · {pct}%</p>
              </div>
              <div className="text-right shrink-0 hidden sm:block">
                <Badge variant="secondary" className="text-xs">{Math.round(c.score).toLocaleString()} pts</Badge>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="shrink-0 h-7 text-xs gap-1"
                disabled={downloading === c.login}
                onClick={() => handleDownload(c, rank)}
              >
                {downloading === c.login ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
                Report
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function VerifyPanel() {
  const [reportId, setReportId] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportId.trim()) return;
    setLoading(true);
    setResult(null);
    try {
      const res = await fetch('/api/gitscrapper/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reportId }),
      });
      setResult(await res.json());
    } catch {
      setResult({ verified: false, message: 'Network error.' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Enter a Certificate ID from a downloaded report to verify its authenticity.</p>
      <form onSubmit={handleVerify} className="flex gap-2">
        <Input
          placeholder="Certificate ID (e.g. A3F9BC01)"
          value={reportId}
          onChange={e => setReportId(e.target.value.toUpperCase())}
          className="font-mono tracking-widest"
        />
        <Button type="submit" disabled={loading || !reportId.trim()}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
          Verify
        </Button>
      </form>

      {result && (
        <div className={`rounded-lg border p-4 ${result.verified ? 'border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30' : 'border-red-200 bg-red-50 dark:bg-red-950/30'}`}>
          <div className="flex items-center gap-2 mb-2">
            {result.verified
              ? <ShieldCheck className="h-5 w-5 text-emerald-500" />
              : <ShieldX className="h-5 w-5 text-red-500" />}
            <span className={`font-semibold text-sm ${result.verified ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
              {result.verified ? 'Verified & Authentic' : 'Verification Failed'}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">{result.message}</p>
          {result.verified && result.details && (
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div><span className="text-muted-foreground">Contributor:</span> <span className="font-medium">{result.details.contributor}</span></div>
              <div><span className="text-muted-foreground">Repository:</span> <span className="font-medium">{result.details.repo}</span></div>
              <div className="col-span-2"><span className="text-muted-foreground">Hash:</span> <span className="font-mono text-blue-600 dark:text-blue-400 break-all">{result.details.contentHash}</span></div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Main Modal ───────────────────────────────────────────────────────────────

interface GitScrapperModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type Step = 'input' | 'results';

export function GitScrapperModal({ open, onOpenChange }: GitScrapperModalProps) {
  const [step, setStep] = useState<Step>('input');
  const [repoInput, setRepoInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [repoData, setRepoData] = useState<RepoData | null>(null);
  const [lastCertId, setLastCertId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('analytics');

  const parseRepo = (input: string): { owner: string; repo: string } | null => {
    const urlMatch = input.match(/github\.com\/([^/]+)\/([^/\s]+)/);
    if (urlMatch) return { owner: urlMatch[1], repo: urlMatch[2].replace('.git', '') };
    const parts = input.trim().split('/');
    if (parts.length === 2 && parts[0] && parts[1]) return { owner: parts[0], repo: parts[1] };
    return null;
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseRepo(repoInput);
    if (!parsed) {
      setError('Enter a valid GitHub URL or owner/repo format');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/gitscrapper/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      setRepoData({ ...data, owner: parsed.owner, repo: parsed.repo });
      setStep('results');
      setActiveTab('analytics');
    } catch (err: any) {
      setError(err.message || 'Failed to analyze repository');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setStep('input');
    setRepoData(null);
    setError(null);
    setLastCertId(null);
  };

  const handleClose = (open: boolean) => {
    if (!open) handleReset();
    onOpenChange(open);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Github className="h-5 w-5" />
            Git Scrapper
            {repoData && (
              <Badge variant="outline" className="ml-2 font-mono text-xs">
                {repoData.owner}/{repoData.repo}
              </Badge>
            )}
          </DialogTitle>
          <DialogDescription>
            Analyze GitHub repositories, visualize contributor performance, and generate verified PDF reports.
          </DialogDescription>
        </DialogHeader>

        {/* ── Step 1: Input ── */}
        {step === 'input' && (
          <div className="space-y-6 py-2">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-center">
              {[
                { icon: '📊', title: 'Commit Activity', desc: 'Track repository activity over time' },
                { icon: '🏆', title: 'Leaderboards', desc: 'Top contributors ranked by score' },
                { icon: '📄', title: 'PDF Reports', desc: 'Download verified contributor certificates' },
              ].map((f, i) => (
                <div key={i} className="rounded-lg border p-4 bg-muted/20">
                  <div className="text-2xl mb-2">{f.icon}</div>
                  <p className="font-medium text-sm">{f.title}</p>
                  <p className="text-xs text-muted-foreground mt-1">{f.desc}</p>
                </div>
              ))}
            </div>

            <form onSubmit={handleAnalyze} className="space-y-3">
              <div className="flex gap-2">
                <Input
                  placeholder="e.g. facebook/react or https://github.com/facebook/react"
                  value={repoInput}
                  onChange={e => setRepoInput(e.target.value)}
                  className="flex-1"
                  autoFocus
                />
                <Button type="submit" disabled={loading || !repoInput.trim()}>
                  {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Search className="h-4 w-4 mr-2" />}
                  Analyze
                </Button>
              </div>
              {error && (
                <div className="flex items-center gap-2 text-sm text-destructive">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  {error}
                </div>
              )}
            </form>
          </div>
        )}

        {/* ── Step 2: Results ── */}
        {step === 'results' && repoData && (
          <div className="space-y-4 py-2">
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={handleReset} className="gap-1 h-7 text-xs">
                <ArrowLeft className="h-3 w-3" /> New Analysis
              </Button>
              {lastCertId && (
                <Badge variant="outline" className="text-xs font-mono gap-1">
                  <ShieldCheck className="h-3 w-3 text-emerald-500" />
                  Last cert: {lastCertId}
                </Badge>
              )}
            </div>

            <AnalyticsCards summary={repoData.summary} />

            <Tabs value={activeTab} onValueChange={setActiveTab}>
              <TabsList className="w-full">
                <TabsTrigger value="analytics" className="flex-1 gap-1 text-xs">
                  <BarChart3 className="h-3 w-3" /> Charts
                </TabsTrigger>
                <TabsTrigger value="leaderboard" className="flex-1 gap-1 text-xs">
                  <Trophy className="h-3 w-3" /> Leaderboard
                </TabsTrigger>
                <TabsTrigger value="verify" className="flex-1 gap-1 text-xs">
                  <ShieldCheck className="h-3 w-3" /> Verify
                </TabsTrigger>
              </TabsList>

              <TabsContent value="analytics" className="space-y-3 mt-3">
                <CommitChart data={repoData.commitsByDate} />
                <CommitsBarChart contributors={repoData.contributors} />
              </TabsContent>

              <TabsContent value="leaderboard" className="mt-3">
                <Leaderboard
                  contributors={repoData.contributors}
                  owner={repoData.owner}
                  repo={repoData.repo}
                  summary={repoData.summary}
                  onVerify={certId => { setLastCertId(certId); setActiveTab('verify'); }}
                />
              </TabsContent>

              <TabsContent value="verify" className="mt-3">
                <VerifyPanel />
              </TabsContent>
            </Tabs>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
