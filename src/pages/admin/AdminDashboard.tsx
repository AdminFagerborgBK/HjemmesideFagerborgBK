import { AdminLayout } from '@/components/admin/AdminLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAdminNews } from '@/hooks/useAdminNews';
import { useSiteVideos } from '@/hooks/useSiteVideos';

import { supabase } from '@/integrations/supabase/client';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { buildVisitSeries, busiestVisitPoint } from '@/lib/visitSeries';
import { FileText, Video, Mail, Download, FileEdit, Users, Zap, BookOpen, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { downloadManual } from '@/lib/generateManual';
import fagerborgLogo from '@/assets/fagerborg-logo.png';

const VISIT_RANGES = [
  { key: '7', label: '7 dager', days: 7, bucket: 'day' },
  { key: '30', label: '30 dager', days: 30, bucket: 'day' },
  { key: '90', label: '90 dager', days: 90, bucket: 'day' },
  { key: 'all', label: 'Alt sammen', days: null, bucket: 'week' },
] as const;

type VisitRangeKey = (typeof VISIT_RANGES)[number]['key'];

const visitSince = (days: number | null) =>
  days === null ? undefined : new Date(Date.now() - days * 86_400_000).toISOString();

const AdminDashboard = () => {
  const { data: news } = useAdminNews();
  const { data: videos } = useSiteVideos(true);
  const [visitRange, setVisitRange] = useState<VisitRangeKey>('30');
  const activeVisitRange = VISIT_RANGES.find(r => r.key === visitRange) ?? VISIT_RANGES[1];

  const { data: newsletterStats } = useQuery({
    queryKey: ['dashboard-newsletter-stats'],
    queryFn: async () => {
      const { data: newsletters, error } = await supabase
        .from('newsletters')
        .select('status, sent_count');
      if (error) throw error;
      const sent = newsletters?.filter(n => n.status === 'sent') || [];
      const drafts = newsletters?.filter(n => n.status === 'draft') || [];
      return { sent: sent.length, drafts: drafts.length, totalRecipients: sent.reduce((sum, n) => sum + (n.sent_count || 0), 0) };
    },
  });

  const { data: visitTotals } = useQuery({
    queryKey: ['dashboard-visit-totals', visitRange],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('page_visit_totals', {
        p_since: visitSince(activeVisitRange.days),
      });
      if (error) throw error;
      return data?.[0] ?? null;
    },
  });

  const { data: visitSeries } = useQuery({
    queryKey: ['dashboard-visit-series', visitRange],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('page_visit_stats', {
        p_since: visitSince(activeVisitRange.days),
        p_bucket: activeVisitRange.bucket,
      });
      if (error) throw error;
      return buildVisitSeries(data ?? [], activeVisitRange.bucket);
    },
  });

  const busiestVisit = busiestVisitPoint(visitSeries ?? []);

  const stats = [
    { 
      label: 'Nyheter', 
      count: news?.length || 0, 
      published: news?.filter(n => n.is_published).length || 0,
      icon: FileText,
      path: '/admin/posts',
      color: 'bg-blue-500'
    },
    { 
      label: 'Videoer', 
      count: videos?.length || 0, 
      published: videos?.filter(v => v.status === 'published').length || 0,
      icon: Video,
      path: '/admin/videos',
      color: 'bg-purple-500'
    },
    { 
      label: 'Nyhetsbrev', 
      count: (newsletterStats?.sent || 0) + (newsletterStats?.drafts || 0), 
      published: newsletterStats?.sent || 0,
      icon: Mail,
      path: '/admin/newsletters',
      color: 'bg-amber-500'
    },
  ];

  const quickLinks = [
    { label: 'Opprett nytt innlegg', icon: FileText, path: '/admin/posts/new', color: 'text-blue-500' },
    { label: 'Legg til video', icon: Video, path: '/admin/videos/new', color: 'text-purple-500' },
    { label: 'Legg til person', icon: Users, path: '/admin/roster/new', color: 'text-green-500' },
    { label: 'Rediger sider', icon: FileEdit, path: '/admin/pages', color: 'text-orange-500' },
  ];

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold">Oversikt</h1>
          <p className="text-muted-foreground">Velkommen til administrasjonspanelet</p>
        </div>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="text-lg">Besøk på nettsiden</CardTitle>
                <CardDescription>
                  {activeVisitRange.days === null ? 'Hele perioden' : `Siste ${activeVisitRange.label.toLowerCase()}`}. Telles fra 15. november 2026.
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-1">
                {VISIT_RANGES.map(r => (
                  <Button
                    key={r.key}
                    size="sm"
                    variant={r.key === visitRange ? 'default' : 'outline'}
                    onClick={() => setVisitRange(r.key)}
                  >
                    {r.label}
                  </Button>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <div className="text-3xl font-bold">{visitTotals?.visitors ?? '–'}</div>
                <p className="text-xs text-muted-foreground">besøkende · {visitTotals?.views ?? 0} sidevisninger</p>
              </div>
              <div>
                <div className="text-3xl font-bold">{busiestVisit ? busiestVisit.visitors : '–'}</div>
                <p className="text-xs text-muted-foreground">
                  høyest besøk {busiestVisit ? busiestVisit.longLabel.toLowerCase() : 'i denne perioden'}
                </p>
              </div>
              <div>
                <div className="text-3xl font-bold text-muted-foreground">{visitTotals?.bot_views ?? '–'}</div>
                <p className="text-xs text-muted-foreground">sidevisninger fra roboter (søkemotorer o.l.), holdt utenfor</p>
              </div>
            </div>

            {(visitSeries?.length ?? 0) > 0 ? (
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={visitSeries} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
                      tickLine={false}
                      axisLine={{ stroke: 'hsl(var(--border))' }}
                      interval="preserveStartEnd"
                      minTickGap={18}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      width={36}
                    />
                    <Tooltip
                      cursor={{ fill: 'hsl(var(--muted))', opacity: 0.4 }}
                      labelFormatter={(_label, payload) => payload?.[0]?.payload?.longLabel ?? ''}
                      contentStyle={{
                        background: 'hsl(var(--card))',
                        border: '1px solid hsl(var(--border))',
                        borderRadius: 8,
                        fontSize: 12,
                      }}
                    />
                    <Bar dataKey="visitors" name="Besøkende" fill="hsl(var(--primary))" radius={[3, 3, 0, 0]} maxBarSize={26} />
                    <Bar dataKey="views" name="Sidevisninger" fill="hsl(var(--muted-foreground))" fillOpacity={0.35} radius={[3, 3, 0, 0]} maxBarSize={26} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Ingen besøk er registrert i denne perioden ennå.</p>
            )}
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {stats.map(({ label, count, published, icon: Icon, path, color }) => (
            <Link key={path} to={path}>
              <Card className="hover:shadow-lg transition-shadow cursor-pointer">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    {label}
                  </CardTitle>
                  <div className={`p-2 rounded-lg ${color}`}>
                    <Icon className="h-5 w-5 text-white" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold">{count}</div>
                  <p className="text-xs text-muted-foreground">
                    {published} publisert / aktiv
                  </p>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card className="border-l-4 border-l-primary">
            <CardHeader className="pb-3">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-primary/10">
                  <Zap className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <CardTitle className="text-lg">Hurtiglenker</CardTitle>
                  <CardDescription>Kom raskt i gang</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-1">
              {quickLinks.map(({ label, icon: Icon, path, color }) => (
                <Link key={path} to={path} className="flex items-center justify-between p-3 rounded-lg hover:bg-muted transition-colors group">
                  <div className="flex items-center gap-3">
                    <Icon className={`h-5 w-5 ${color}`} />
                    <span className="font-medium">{label}</span>
                  </div>
                  <ArrowRight className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                </Link>
              ))}
            </CardContent>
          </Card>

          <Card className="border-l-4 border-l-secondary overflow-hidden">
            <CardHeader className="pb-3">
              <div className="flex items-center gap-3">
                <img src={fagerborgLogo} alt="Fagerborg BK" className="h-10 w-10 object-contain" />
                <div>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <BookOpen className="h-5 w-5" />
                    Brukermanual
                  </CardTitle>
                  <CardDescription>Komplett guide til admin-panelet</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Illustrert manual med guider for alle funksjoner – fra publisering til kampstyring.
              </p>
              <Button onClick={() => downloadManual()} className="gap-2 w-full">
                <Download className="h-4 w-4" />
                Last ned brukermanual (HTML)
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </AdminLayout>
  );
};

export default AdminDashboard;
