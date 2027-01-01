'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient, ApiResponse } from '@/lib/api';
import {
  BarChart3,
  TrendingUp,
  Users,
  GraduationCap,
  DollarSign,
  Award,
  Layers,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Sparkles,
  FlaskConical,
  RefreshCw,
  Flame,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface InstitutionAnalyticsViewProps {
  institutionId: string;
}

export function InstitutionAnalyticsView({ institutionId }: InstitutionAnalyticsViewProps) {
  const [selectedFunnel, setSelectedFunnel] = useState<string>('learner_acquisition');
  const [funnelDays, setFunnelDays] = useState<number>(30);

  // 1. Fetch High-Level Summary
  const {
    data: summaryData,
    isLoading: isSummaryLoading,
    refetch: refetchSummary,
  } = useQuery({
    queryKey: ['analytics-summary', institutionId],
    queryFn: async () => {
      const res = await apiClient.get<any, ApiResponse<any>>(`/analytics/institutions/${institutionId}`);
      return res.data;
    },
    enabled: Boolean(institutionId),
  });

  // 2. Fetch Conversion Funnel
  const {
    data: funnelData,
    isLoading: isFunnelLoading,
    refetch: refetchFunnel,
  } = useQuery({
    queryKey: ['analytics-funnel', institutionId, selectedFunnel, funnelDays],
    queryFn: async () => {
      const res = await apiClient.get<any, ApiResponse<any>>(
        `/analytics/institutions/${institutionId}/funnels?funnel=${selectedFunnel}&timeframe_days=${funnelDays}`
      );
      return res.data;
    },
    enabled: Boolean(institutionId),
  });

  // 3. Fetch Cohort Retention
  const {
    data: retentionData,
    isLoading: isRetentionLoading,
  } = useQuery({
    queryKey: ['analytics-retention', institutionId],
    queryFn: async () => {
      const res = await apiClient.get<any, ApiResponse<any>>(
        `/analytics/institutions/${institutionId}/retention?period_unit=week&lookback_periods=6`
      );
      return res.data;
    },
    enabled: Boolean(institutionId),
  });

  // 4. Fetch Learning Outcomes Scorecard
  const {
    data: scorecardData,
    isLoading: isScorecardLoading,
  } = useQuery({
    queryKey: ['analytics-scorecard', institutionId],
    queryFn: async () => {
      const res = await apiClient.get<any, ApiResponse<any>>(
        `/analytics/institutions/${institutionId}/learning-outcomes`
      );
      return res.data;
    },
    enabled: Boolean(institutionId),
  });

  // 5. Fetch Active Experiments
  const { data: experimentsData } = useQuery({
    queryKey: ['experiments-list'],
    queryFn: async () => {
      const res = await apiClient.get<any, ApiResponse<any>>('/experiments');
      return res.data;
    },
  });

  const handleRefreshAll = () => {
    refetchSummary();
    refetchFunnel();
    toast.success('Analytics dashboards synchronized');
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-border/40 pb-5">
        <div>
          <h2 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-indigo-500" />
            Product Analytics & Learning Outcomes
          </h2>
          <p className="text-xs text-muted-foreground mt-1">
            Authoritative multi-tenant telemetry: conversion funnels, cohort retention, and educational effectiveness scorecard.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={handleRefreshAll}
            className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium border border-border/80 bg-background hover:bg-muted transition-colors rounded-none"
          >
            <RefreshCw className="w-3.5 h-3.5 text-muted-foreground" />
            Refresh Telemetry
          </button>
        </div>
      </div>

      {/* KPI Headline Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 border border-border/60 bg-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total Students</span>
            <Users className="w-4 h-4 text-sky-500" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono">
              {summaryData?.total_students ?? 0}
            </span>
            <span className="text-[10px] text-emerald-500 font-medium">
              +{summaryData?.recent_enrollments_count_7d ?? 0} (7d)
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">Verified distinct learner accounts</p>
        </div>

        <div className="p-4 border border-border/60 bg-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Active Enrollments</span>
            <GraduationCap className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono">
              {summaryData?.active_enrollments ?? 0}
            </span>
            <span className="text-[10px] text-muted-foreground">
              / {summaryData?.total_enrollments ?? 0} total
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">Students actively in curriculum</p>
        </div>

        <div className="p-4 border border-border/60 bg-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Completed Enrollments</span>
            <Award className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono">
              {summaryData?.completed_enrollments ?? 0}
            </span>
            <span className="text-[10px] text-emerald-500 font-medium">
              {summaryData?.total_enrollments
                ? `${Math.round(((summaryData?.completed_enrollments || 0) / summaryData.total_enrollments) * 100)}%`
                : '0%'}
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">100% curriculum completion</p>
        </div>

        <div className="p-4 border border-border/60 bg-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total Sales</span>
            <DollarSign className="w-4 h-4 text-violet-500" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono">
              ₹{summaryData?.total_revenue ?? '0.00'}
            </span>
            <span className="text-[10px] text-emerald-500 font-medium">
              ₹{summaryData?.recent_revenue_7d ?? '0.00'} (7d)
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">Gross sales processed; creator payouts are not available yet</p>
        </div>
      </div>

      {/* Section 1: Conversion Funnel Analysis */}
      <div className="border border-border/60 bg-card p-5 space-y-5">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-foreground flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-indigo-400" />
              Conversion Funnel Progression
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Sequenced progression from first touch to verified business or learning outcome.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select value={selectedFunnel} onValueChange={setSelectedFunnel}>
              <SelectTrigger className="h-8 w-64 bg-muted text-xs font-medium">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="learner_acquisition">Learner Acquisition &amp; Purchase</SelectItem>
                <SelectItem value="learning_activation">Learning Activation (Lesson 1 Completion)</SelectItem>
                <SelectItem value="creator_activation">Creator Academy Activation</SelectItem>
              </SelectContent>
            </Select>

            <Select value={String(funnelDays)} onValueChange={(value) => setFunnelDays(Number(value))}>
              <SelectTrigger className="h-8 w-36 bg-muted text-xs font-medium">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="7">Last 7 Days</SelectItem>
                <SelectItem value="30">Last 30 Days</SelectItem>
                <SelectItem value="90">Last 90 Days</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {isFunnelLoading ? (
          <div className="py-12 flex justify-center items-center text-xs text-muted-foreground">
            Computing stage-by-stage progression...
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              {funnelData?.steps?.map((step: any, idx: number) => (
                <div key={step.event_name} className="relative p-3.5 border border-border/60 bg-background/50">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-semibold text-foreground">{step.display_name}</span>
                    <span className="font-mono font-bold text-indigo-400">{step.unique_users}</span>
                  </div>

                  {/* Relative bar */}
                  <div className="w-full bg-muted/60 h-2 mb-3">
                    <div
                      className="bg-indigo-500 h-2 transition-all duration-500"
                      style={{
                        width: `${Math.max(4, step.conversion_from_first_pct || 0)}%`,
                      }}
                    />
                  </div>

                  <div className="flex justify-between text-[11px] text-muted-foreground">
                    <span>Conv from prev:</span>
                    <span className="font-mono font-medium text-foreground">
                      {step.conversion_from_previous_pct}%
                    </span>
                  </div>

                  {idx > 0 && (
                    <div className="flex justify-between text-[11px] text-rose-400/90 mt-1">
                      <span>Drop-off:</span>
                      <span className="font-mono">
                        {step.drop_off_count} ({step.drop_off_pct}%)
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="p-3 bg-muted/30 border border-border/40 flex justify-between items-center text-xs">
              <span className="text-muted-foreground">Overall End-to-End Conversion Rate:</span>
              <span className="font-mono font-bold text-emerald-400 text-sm">
                {funnelData?.overall_conversion_pct ?? 0}%
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Section 2: Educational Learning Outcomes Scorecard */}
      <div className="border border-border/60 bg-card p-5 space-y-5">
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-foreground flex items-center gap-2">
            <GraduationCap className="w-4 h-4 text-emerald-400" />
            Educational Effectiveness Scorecard (Learning Outcomes)
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Real student mastery and comprehension signals — rejecting vanity watch-time metrics.
          </p>
        </div>

        {isScorecardLoading ? (
          <div className="py-8 flex justify-center text-xs text-muted-foreground">
            Evaluating student assessments and mastery gains...
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-3.5 border border-border/60 bg-background/50">
                <span className="text-[11px] font-medium text-muted-foreground uppercase">Objective Mastery Rate</span>
                <div className="mt-2 text-xl font-bold font-mono text-emerald-400">
                  {scorecardData?.overall_objective_mastery_pct ?? 0}%
                </div>
                <p className="text-[10px] text-muted-foreground mt-1">Quiz attempts scoring ≥ 80%</p>
              </div>

              <div className="p-3.5 border border-border/60 bg-background/50">
                <span className="text-[11px] font-medium text-muted-foreground uppercase">Formative Learning Gain</span>
                <div className="mt-2 text-xl font-bold font-mono text-sky-400">
                  +{scorecardData?.average_formative_gain_pct ?? 0}%
                </div>
                <p className="text-[10px] text-muted-foreground mt-1">1st attempt vs best attempt delta</p>
              </div>

              <div className="p-3.5 border border-border/60 bg-background/50">
                <span className="text-[11px] font-medium text-muted-foreground uppercase">Completion Velocity</span>
                <div className="mt-2 text-xl font-bold font-mono text-amber-400">
                  {scorecardData?.median_course_completion_velocity_days ?? 0} d
                </div>
                <p className="text-[10px] text-muted-foreground mt-1">Median days to course certificate</p>
              </div>

              <div className="p-3.5 border border-border/60 bg-background/50">
                <span className="text-[11px] font-medium text-muted-foreground uppercase">Doubt Resolution</span>
                <div className="mt-2 text-xl font-bold font-mono text-violet-400">
                  {scorecardData?.doubt_resolution_efficiency_pct ?? 100}%
                </div>
                <p className="text-[10px] text-muted-foreground mt-1">Answered discussion questions</p>
              </div>
            </div>

            {/* Assessment Breakdown List */}
            {scorecardData?.mastery_by_assessment && scorecardData.mastery_by_assessment.length > 0 && (
              <div className="border border-border/40">
                <div className="bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground grid grid-cols-12">
                  <span className="col-span-5">Assessment Title</span>
                  <span className="col-span-3">Course</span>
                  <span className="col-span-2 text-center">Attempts</span>
                  <span className="col-span-2 text-right">Mastery (≥80%)</span>
                </div>
                <div className="divide-y divide-border/30">
                  {scorecardData.mastery_by_assessment.map((m: any) => (
                    <div key={m.quiz_id} className="px-3 py-2.5 text-xs grid grid-cols-12 items-center">
                      <span className="col-span-5 font-medium truncate">{m.quiz_title}</span>
                      <span className="col-span-3 text-muted-foreground truncate">{m.course_title || 'General'}</span>
                      <span className="col-span-2 text-center font-mono">{m.total_attempts}</span>
                      <span className="col-span-2 text-right font-mono font-medium text-emerald-400">
                        {m.mastery_rate_pct}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Section 3: Cohort Retention Matrix */}
      <div className="border border-border/60 bg-card p-5 space-y-4">
        <div className="flex justify-between items-center">
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-foreground flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-400" />
              Weekly Cohort Retention Matrix
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Meaningful Curriculum Activity (lesson progress, quiz submissions, or course completions).
            </p>
          </div>
          <span className="text-[11px] text-muted-foreground font-mono">
            Benchmark D30: {retentionData?.benchmark_d30_retention_pct ?? 18.5}%
          </span>
        </div>

        {isRetentionLoading ? (
          <div className="py-8 flex justify-center text-xs text-muted-foreground">
            Calculating cohort activity curves...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-border/60 bg-muted/40 text-muted-foreground">
                  <th className="py-2.5 px-3 font-semibold">Cohort</th>
                  <th className="py-2.5 px-3 font-semibold">Size</th>
                  <th className="py-2.5 px-3 text-center">W0</th>
                  <th className="py-2.5 px-3 text-center">W1</th>
                  <th className="py-2.5 px-3 text-center">W2</th>
                  <th className="py-2.5 px-3 text-center">W3</th>
                  <th className="py-2.5 px-3 text-center">W4</th>
                  <th className="py-2.5 px-3 text-center">W5</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30">
                {retentionData?.cohorts?.map((c: any) => (
                  <tr key={c.cohort_date} className="hover:bg-muted/20">
                    <td className="py-2.5 px-3 font-mono font-medium">{c.cohort_date}</td>
                    <td className="py-2.5 px-3 font-mono text-muted-foreground">{c.cohort_size}</td>
                    {[0, 1, 2, 3, 4, 5].map((period) => {
                      const val = c.retention_by_period?.[String(period)];
                      const isAvailable = val !== undefined;
                      return (
                        <td key={period} className="py-2.5 px-3 text-center font-mono">
                          {isAvailable ? (
                            <span
                              className={`px-2 py-0.5 font-medium ${
                                val >= 50
                                  ? 'bg-emerald-500/20 text-emerald-400'
                                  : val >= 20
                                  ? 'bg-sky-500/20 text-sky-400'
                                  : val > 0
                                  ? 'bg-amber-500/20 text-amber-400'
                                  : 'text-muted-foreground'
                              }`}
                            >
                              {val}%
                            </span>
                          ) : (
                            <span className="text-muted-foreground/40">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Section 4: A/B Testing & Optimization Experiments */}
      <div className="border border-border/60 bg-card p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-foreground flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-rose-400" />
            Active Growth Experiments (A/B Testing Framework)
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Deterministic zero-latency variant hashing with automated exposure logging and conversion guardrails.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {experimentsData?.map((exp: any) => (
            <div key={exp.id} className="p-4 border border-border/60 bg-background/60 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-foreground truncate">{exp.name}</span>
                <span className="px-1.5 py-0.5 text-[9px] uppercase font-mono font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  {exp.status}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground line-clamp-2">{exp.description}</p>
              <div className="pt-2 border-t border-border/40 flex justify-between items-center text-[10px]">
                <span className="text-muted-foreground">Target Metric:</span>
                <span className="font-mono font-medium text-sky-400">{exp.target_metric}</span>
              </div>
              <div className="flex justify-between items-center text-[10px]">
                <span className="text-muted-foreground">Traffic:</span>
                <span className="font-mono">{exp.traffic_percentage}% (50/50 split)</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
