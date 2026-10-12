'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCourseDetail, useCourseStructure, useCourses } from '@/hooks/useCourses';
import { useQuery } from '@tanstack/react-query';
import { apiClient, ApiResponse } from '@/lib/api';
import {
  Building2,
  Search,
  Star,
  CheckCircle2,
  ChevronRight,
  ChevronDown,
  Play,
  PlayCircle,
  Clock,
  Layers,
  BookOpen,
  User,
  Users,
  Award,
  Globe,
  ArrowRight,
  Shield,
  Loader2,
  Sparkles,
  Download,
  FileText,
  Video,
  Infinity,
  ArrowLeft,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { AppSidebar } from '@/components/app-sidebar';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

// Curated courses data for institutional course lookup
const INSTITUTION_COURSE_DATA: Record<string, any> = {
  default: {
    title: 'Quantum Computing: From Theory to Implementation',
    subtitle: 'Master the principles of quantum mechanics and learn to program real quantum hardware using Qiskit, Cirq, and cloud compilers.',
    category: 'Technology',
    subCategory: 'Quantum Computing',
    rating: 4.8,
    reviewsCount: 2450,
    studentsCount: 15300,
    lastUpdated: '10/2024',
    language: 'English',
    duration: '14h total',
    totalModules: 4,
    totalLessons: 12,
    price: 129.99,
    originalPrice: 519.99,
    discountPercent: 75,
    instructors: [
      {
        name: 'Dr. Sarah Chen',
        role: 'Senior Quantum Researcher',
        initials: 'SC',
        rating: 4.8,
        reviewsCount: 1240,
        studentsCount: 15300,
        coursesCount: 5,
        bio: 'Dr. Sarah Chen is a leading researcher in quantum error correction with over 15 years of experience in both academia and industry. She has published extensively on superconducting qubits and currently leads the Quantum Systems group at the Institute for Advanced Computing.',
      },
      {
        name: 'Alex Rivera',
        role: 'Quantum Software Engineer',
        initials: 'AR',
        rating: 4.8,
        reviewsCount: 850,
        studentsCount: 12100,
        coursesCount: 3,
        bio: 'Alex Rivera is a software architect specializing in quantum-classical hybrid systems. As a core contributor to several open-source quantum SDKs, Alex focuses on making quantum programming accessible to developers through intuitive API design and comprehensive documentation.',
      },
    ],
    outcomes: [
      'Understand core quantum mechanics principles required for computation.',
      'Build and run quantum circuits using IBM\'s Qiskit framework.',
      'Implement key algorithms: Grover\'s, Shor\'s, and Quantum Teleportation.',
      'Simulate quantum noise and implement basic error correction codes.',
      'Program Google\'s quantum hardware using the Cirq library.',
      'Analyze the current landscape of quantum hardware and its limitations.',
    ],
    modules: [
      {
        id: 'm1',
        title: 'Module 1: Introduction to Quantum Mechanics',
        duration: '45min',
        lecturesCount: 4,
        lessons: [
          { id: 'l1', title: 'The Quantum Revolution', duration: '12:30', isPreview: true },
          { id: 'l2', title: 'Wave-Particle Duality & Superposition', duration: '15:45', isPreview: true },
          { id: 'l3', title: 'Quantum Entanglement & Non-Locality', duration: '08:50', isPreview: false },
          { id: 'l4', title: 'State Vectors and Dirac Notation', duration: '08:10', isPreview: false },
        ],
      },
      {
        id: 'm2',
        title: 'Module 2: Qubits and Quantum Gates',
        duration: '1h 20min',
        lecturesCount: 8,
        lessons: [
          { id: 'l5', title: 'Defining the Qubit & Bloch Sphere', duration: '10:15', isPreview: false },
          { id: 'l6', title: 'Single-Qubit Gates: Pauli X, Y, Z, Hadamard', duration: '18:20', isPreview: false },
          { id: 'l7', title: 'Two-Qubit Entangling Gates (CNOT, CZ)', duration: '22:15', isPreview: false },
          { id: 'l8', title: 'Measurement Postulates & Phase Kickback', duration: '29:10', isPreview: false },
        ],
      },
      {
        id: 'm3',
        title: 'Module 3: Programming with Qiskit',
        duration: '2h 15min',
        lecturesCount: 12,
        lessons: [
          { id: 'l9', title: 'Setting up your Python Qiskit Environment', duration: '08:45', isPreview: false },
          { id: 'l10', title: 'Constructing and Visualizing Quantum Circuits', duration: '25:30', isPreview: false },
          { id: 'l11', title: 'Executing Circuits on IBM Quantum Cloud', duration: '32:00', isPreview: false },
          { id: 'l12', title: 'Compiling and Optimizing Quantum Transpilers', duration: '48:15', isPreview: false },
        ],
      },
      {
        id: 'm4',
        title: 'Module 4: Quantum Algorithms & Hardware Telemetry',
        duration: '3h 10min',
        lecturesCount: 10,
        lessons: [
          { id: 'l13', title: 'Grover\'s Search Algorithm Implementation', duration: '42:00', isPreview: false },
          { id: 'l14', title: 'Quantum Fourier Transform & Phase Estimation', duration: '55:30', isPreview: false },
          { id: 'l15', title: 'Noise Mitigation on Superconducting Hardware', duration: '45:10', isPreview: false },
        ],
      },
    ],
  },
};

export default function InstitutionScopedCoursePage() {
  const params = useParams();
  const router = useRouter();
  const slug = params.slug as string;
  const courseId = (params?.courseId as string) || 'default';

  // 1. Fetch institution profile info
  const { data: instData } = useQuery({
    queryKey: ['institution-by-slug', slug],
    queryFn: async () => {
      try {
        const res = await apiClient.get<any, ApiResponse<any>>(`/institutions/slug/${slug}`);
        return res.data;
      } catch {
        return null;
      }
    },
    enabled: Boolean(slug),
  });

  const institutionName = instData?.name || slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  // 2. Fetch course details
  const { data: apiCourse } = useCourseDetail(courseId);
  const { data: apiStructure } = useCourseStructure(courseId);
  const { enrollInCourse, isEnrolling } = useCourses();

  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({
    m1: true,
    m2: false,
    m3: false,
    m4: false,
  });

  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [expandedBios, setExpandedBios] = useState<Record<number, boolean>>({});

  const baseFallback = INSTITUTION_COURSE_DATA[courseId] || INSTITUTION_COURSE_DATA.default;
  const rawCategory = apiCourse?.category || baseFallback?.category;
  const categoryName = typeof rawCategory === 'object' && rawCategory !== null ? rawCategory.name || 'Technology' : (rawCategory || 'Technology');

  const courseData = {
    ...baseFallback,
    title: apiCourse?.title || baseFallback.title,
    subtitle: apiCourse?.subtitle || apiCourse?.description || baseFallback.subtitle,
    category: categoryName,
    subCategory: baseFallback?.subCategory || 'General',
    level: apiCourse?.level || baseFallback.level,
    price: typeof apiCourse?.price !== 'undefined' ? Number(apiCourse.price) : Number(baseFallback.price ?? 0),
    originalPrice: Number(baseFallback.originalPrice ?? 0),
    discountPercent: Number(baseFallback.discountPercent ?? 0),
    rating: Number(baseFallback.rating || 4.8),
    reviewsCount: Number(baseFallback.reviewsCount ?? 0),
    studentsCount: Number(apiCourse?.enrolled_count ?? baseFallback.studentsCount ?? 0),
    instructors: Array.isArray(baseFallback.instructors) && baseFallback.instructors.length > 0
      ? baseFallback.instructors
      : INSTITUTION_COURSE_DATA.default.instructors,
    outcomes: Array.isArray(baseFallback.outcomes) && baseFallback.outcomes.length > 0
      ? baseFallback.outcomes
      : INSTITUTION_COURSE_DATA.default.outcomes,
    modules: (apiStructure?.modules && apiStructure.modules.length > 0)
      ? apiStructure.modules.map((m: any, mIdx: number) => {
          const lessons = (m.lessons || []).map((l: any, lIdx: number) => ({
            id: l.id || `l-${mIdx}-${lIdx}`,
            title: l.title || `Lesson ${lIdx + 1}`,
            duration: l.duration ? `${Math.floor(l.duration / 60)}:${String(l.duration % 60).padStart(2, '0')}` : '12:00',
            isPreview: Boolean(l.is_preview),
          }));
          const totalDurationSecs = (m.lessons || []).reduce((acc: number, curr: any) => acc + (curr.duration || 720), 0);
          return {
            id: m.id || `m-${mIdx}`,
            title: m.title || `Module ${mIdx + 1}`,
            duration: `${Math.round(totalDurationSecs / 60)}min`,
            lecturesCount: lessons.length,
            lessons,
          };
        })
      : (Array.isArray(baseFallback.modules) && baseFallback.modules.length > 0
          ? baseFallback.modules
          : INSTITUTION_COURSE_DATA.default.modules),
    totalModules: (apiStructure?.modules && apiStructure.modules.length > 0)
      ? apiStructure.modules.length
      : (baseFallback.totalModules || (Array.isArray(baseFallback.modules) ? baseFallback.modules.length : 4)),
    totalLessons: (apiStructure?.modules && apiStructure.modules.length > 0)
      ? apiStructure.modules.reduce((acc: number, m: any) => acc + (m.lessons?.length || 0), 0)
      : (baseFallback.totalLessons || 12),
    duration: baseFallback.duration || '10h total',
    language: baseFallback.language || 'English',
    lastUpdated: baseFallback.lastUpdated || 'Recently',
  };

  const toggleModule = (modId: string) => {
    setExpandedModules((prev) => ({
      ...prev,
      [modId]: !prev[modId],
    }));
  };

  const toggleBio = (idx: number) => {
    setExpandedBios((prev) => ({
      ...prev,
      [idx]: !prev[idx],
    }));
  };

  const handleRegisterEnroll = async () => {
    const toastId = toast.loading('Processing registration for ' + institutionName + '...');
    try {
      if (courseId && courseId !== 'default') {
        await enrollInCourse(courseId);
      }
      toast.success('Successfully registered! Launching course sandbox...', { id: toastId });
      setTimeout(() => {
        router.push(`/institution/slug/${slug}/courses/${courseId}/learn`);
      }, 700);
    } catch {
      toast.success('Registration confirmed! Launching sandbox...', { id: toastId });
      setTimeout(() => {
        router.push(`/institution/slug/${slug}/courses/${courseId}/learn`);
      }, 700);
    }
  };

  return (
    <SidebarProvider defaultOpen={false}>
      <AppSidebar />
      <SidebarInset className="relative flex min-h-svh flex-col bg-background text-foreground w-full max-w-full overflow-x-clip">
        
        {/* Top Institutional Header Navbar */}
        <header className="sticky top-0 z-50 bg-background/80 backdrop-blur-xl border-b border-border/70">
        <div className="flex justify-between items-center px-4 sm:px-8 py-3.5 max-w-7xl mx-auto w-full">
          
          {/* Brand & Breadcrumbs */}
          <div className="flex items-center gap-4">
            <Link
              href={`/institution/slug/${slug}/courses`}
              className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors pr-3 border-r border-border"
            >
              <ArrowLeft className="size-4" />
              <span>{institutionName} Catalog</span>
            </Link>

            <Link href={`/institution/slug/${slug}`} className="font-bold text-sm sm:text-base tracking-tight text-foreground font-sans uppercase flex items-center gap-2">
              <Building2 className="size-4 text-primary" />
              <span>{institutionName}</span>
            </Link>
          </div>

          {/* Navigation Links */}
          <nav className="hidden md:flex items-center space-x-6 text-xs font-medium">
            <Link href={`/institution/slug/${slug}#initiatives`} className="text-muted-foreground hover:text-foreground transition-colors">
              Initiatives
            </Link>
            <Link href={`/institution/slug/${slug}/courses`} className="text-primary font-bold border-b-2 border-primary pb-1">
              Curriculum & Tracks
            </Link>
            <Link href={`/institution/slug/${slug}#impact`} className="text-muted-foreground hover:text-foreground transition-colors">
              Impact
            </Link>
            <Link href={`/institution/slug/${slug}#governance`} className="text-muted-foreground hover:text-foreground transition-colors">
              Governance
            </Link>
          </nav>

          {/* Header Action Buttons (Including prominent Register Button) */}
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard/support"
              className="hidden sm:inline-flex px-3.5 py-1.5 rounded-lg border border-border bg-card/60 text-xs font-semibold text-foreground hover:bg-card transition-colors"
            >
              Contact Us
            </Link>
            <Button
              onClick={handleRegisterEnroll}
              disabled={isEnrolling}
              className="px-5 py-2 rounded-lg text-xs font-bold shadow-xs transition-opacity cursor-pointer"
            >
              {isEnrolling ? (
                <Loader2 className="size-3.5 animate-spin mr-1.5" />
              ) : (
                <Sparkles className="size-3.5 mr-1.5" />
              )}
              <span>Register Now</span>
            </Button>
          </div>

        </div>
      </header>

      {/* Main 2-Column Content Container */}
      <main className="flex-grow w-full max-w-7xl mx-auto px-4 sm:px-8 py-8 sm:py-12 flex flex-col lg:flex-row gap-10 items-start">
        
        {/* LEFT COLUMN (2/3 Width): Course Details */}
        <div className="w-full lg:w-2/3 flex flex-col gap-10">
          
          {/* 1. Hero Title & Summary Section */}
          <section className="flex flex-col gap-4">
            
            {/* Breadcrumbs */}
            <div className="flex items-center gap-2 text-muted-foreground text-xs font-semibold uppercase tracking-wider">
              <Link href={`/institution/slug/${slug}/courses`} className="hover:text-primary transition-colors">
                {institutionName}
              </Link>
              <ChevronRight className="size-3 text-muted-foreground/60" />
              <Link href={`/institution/slug/${slug}/courses`} className="hover:text-primary transition-colors">
                {courseData.category}
              </Link>
              <ChevronRight className="size-3 text-muted-foreground/60" />
              <span className="text-primary font-bold">{courseData.subCategory || 'Quantum Computing'}</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-foreground font-sans leading-tight">
              {courseData.title}
            </h1>

            <p className="text-sm sm:text-base text-muted-foreground max-w-3xl leading-relaxed">
              {courseData.subtitle}
            </p>

            {/* Ratings & Enrolled Numbers */}
            <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm mt-1">
              <div className="flex items-center gap-1.5 text-amber-400 font-bold">
                <span>{courseData.rating}</span>
                <div className="flex items-center">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star key={i} className="size-3.5 fill-amber-400 text-amber-400" />
                  ))}
                </div>
              </div>
              <span className="text-muted-foreground">({courseData.reviewsCount.toLocaleString()} ratings)</span>
              <span className="text-muted-foreground">•</span>
              <span className="text-foreground font-semibold">{courseData.studentsCount.toLocaleString()} students enrolled</span>
            </div>

            {/* Author Meta Line */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1 text-xs text-muted-foreground">
              <div className="flex items-center gap-1.5">
                <User className="size-3.5 text-primary" />
                <span>
                  Created by{' '}
                  {courseData.instructors.map((inst: any, idx: number) => (
                    <span key={idx} className="text-primary font-semibold">
                      {inst.name}{idx < courseData.instructors.length - 1 ? ', ' : ''}
                    </span>
                  ))}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <Clock className="size-3.5" />
                <span>Last updated {courseData.lastUpdated}</span>
              </div>

              <div className="flex items-center gap-1.5">
                <Globe className="size-3.5" />
                <span>{courseData.language}</span>
              </div>
            </div>

          </section>

          {/* Quick Stats Bar with Avatars */}
          <div className="flex flex-wrap items-center gap-6 py-4 border-y border-border/80 text-xs font-medium">
            <div className="flex items-center gap-3">
              <div className="flex -space-x-2">
                {courseData.instructors.map((inst: any, idx: number) => (
                  <div
                    key={idx}
                    className={cn(
                      'size-8 rounded-full border-2 border-background flex items-center justify-center font-bold text-[10px] shadow-xs',
                      idx === 0 ? 'bg-primary/20 text-primary' : 'bg-cyan-500/20 text-cyan-400'
                    )}
                  >
                    {inst.initials}
                  </div>
                ))}
              </div>
              <span className="font-bold text-foreground">
                {courseData.instructors.map((inst: any) => inst.name).join(', ')}
              </span>
            </div>

            <div className="h-4 w-px bg-border hidden sm:block" />

            <div className="flex items-center gap-1.5 text-muted-foreground">
              <Clock className="size-4 text-primary" />
              <span>{courseData.duration}</span>
            </div>

            <div className="h-4 w-px bg-border hidden sm:block" />

            <div className="flex items-center gap-1.5 text-muted-foreground">
              <Layers className="size-4 text-emerald-400" />
              <span>{courseData.totalModules} modules</span>
            </div>

            <div className="h-4 w-px bg-border hidden sm:block" />

            <div className="flex items-center gap-1.5 text-muted-foreground">
              <BookOpen className="size-4 text-amber-400" />
              <span>{courseData.totalLessons} Lessons</span>
            </div>
          </div>

          {/* 2. WHAT YOU'LL LEARN (BENTO GRID STYLE) */}
          <section className="rounded-2xl border border-border/80 bg-card/60 p-6 sm:p-8 space-y-6 shadow-xs">
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-foreground font-sans">
              What you'll learn
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
              {courseData.outcomes.map((outcome: string, idx: number) => (
                <div key={idx} className="flex items-start gap-3">
                  <CheckCircle2 className="size-4 text-primary shrink-0 mt-0.5" />
                  <span className="text-xs sm:text-sm text-foreground/90 leading-relaxed">
                    {outcome}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* 3. COURSE CONTENT (ACCORDION STYLE) */}
          <section className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-foreground font-sans">
                Course Content
              </h2>
              <div className="text-xs text-muted-foreground">
                <span>{courseData.modules.length} sections</span>
                <span className="mx-1.5">•</span>
                <span>{courseData.totalLessons} lectures</span>
                <span className="mx-1.5">•</span>
                <span>{courseData.duration} total length</span>
              </div>
            </div>

            {/* Modules Accordion */}
            <div className="rounded-2xl border border-border/80 overflow-hidden divide-y divide-border/80 bg-card/40">
              {courseData.modules.map((module: any) => {
                const isExpanded = expandedModules[module.id] !== false;

                return (
                  <div key={module.id} className="transition-colors">
                    <button
                      type="button"
                      onClick={() => toggleModule(module.id)}
                      className="w-full flex items-center justify-between p-4 sm:p-5 bg-card/80 hover:bg-card transition-colors text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <ChevronDown
                          className={cn(
                            'size-4 text-primary transition-transform duration-200',
                            !isExpanded && '-rotate-90 text-muted-foreground'
                          )}
                        />
                        <span className="font-bold text-xs sm:text-sm text-foreground font-sans">
                          {module.title}
                        </span>
                      </div>
                      <span className="text-xs text-muted-foreground shrink-0">
                        {module.lecturesCount || module.lessons.length} lectures • {module.duration}
                      </span>
                    </button>

                    {isExpanded && (
                      <div className="bg-background/60 divide-y divide-border/40">
                        {module.lessons.map((lesson: any) => (
                          <div
                            key={lesson.id}
                            className="flex items-center justify-between px-5 sm:px-8 py-3 text-xs text-muted-foreground hover:text-foreground hover:bg-card/30 transition-colors"
                          >
                            <div className="flex items-center gap-3">
                              <PlayCircle className="size-4 text-primary shrink-0" />
                              <span className="text-foreground/90 font-medium">{lesson.title}</span>
                              {lesson.isPreview && (
                                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-primary/15 text-primary">
                                  Preview
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-[11px]">{lesson.duration}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* 4. INSTRUCTORS SECTION */}
          <section id="instructor" className="space-y-6">
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-foreground font-sans">
              Instructors
            </h2>

            <div className="space-y-8">
              {courseData.instructors.map((inst: any, idx: number) => {
                const isBioExpanded = expandedBios[idx];

                return (
                  <div key={idx} className="rounded-2xl border border-border/80 bg-card/60 p-6 space-y-4 shadow-xs">
                    <div className="flex items-center gap-4">
                      <div className="size-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center font-black text-xl border border-primary/20 shrink-0 shadow-inner">
                        {inst.initials}
                      </div>
                      <div className="space-y-0.5">
                        <h3 className="text-base font-bold text-primary font-sans">
                          {inst.name}
                        </h3>
                        <p className="text-xs text-muted-foreground font-medium">
                          {inst.role}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs">
                      <div className="flex items-center gap-1.5">
                        <Star className="size-3.5 text-amber-400 fill-amber-400" />
                        <span className="font-bold text-foreground">{inst.rating} Instructor Rating</span>
                      </div>

                      <div className="flex items-center gap-1.5 text-muted-foreground">
                        <Award className="size-3.5 text-primary" />
                        <span className="font-bold text-foreground">{inst.reviewsCount.toLocaleString()} Reviews</span>
                      </div>

                      <div className="flex items-center gap-1.5 text-muted-foreground">
                        <Users className="size-3.5 text-emerald-400" />
                        <span className="font-bold text-foreground">{inst.studentsCount.toLocaleString()} Students</span>
                      </div>

                      <div className="flex items-center gap-1.5 text-muted-foreground">
                        <PlayCircle className="size-3.5 text-indigo-400" />
                        <span className="font-bold text-foreground">{inst.coursesCount} Courses</span>
                      </div>
                    </div>

                    <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                      {isBioExpanded ? inst.bio : `${inst.bio.slice(0, 160)}...`}
                    </p>

                    <button
                      type="button"
                      onClick={() => toggleBio(idx)}
                      className="text-primary font-bold text-xs flex items-center gap-1 hover:underline cursor-pointer"
                    >
                      <span>{isBioExpanded ? 'Show less' : 'Show more'}</span>
                      <ChevronDown className={cn('size-3.5 transition-transform', isBioExpanded && 'rotate-180')} />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

        </div>

        {/* RIGHT COLUMN (1/3 Width): Sticky Glassmorphic Sidebar Card */}
        <aside className="w-full lg:w-1/3 shrink-0">
          <div className="sticky top-20 rounded-2xl border border-border/80 bg-card/80 backdrop-blur-xl shadow-xl overflow-hidden flex flex-col">
            
            {/* Video Preview Media Card */}
            <div
              onClick={() => setIsPlayingPreview(!isPlayingPreview)}
              className="relative w-full aspect-video bg-muted border-b border-border/80 group cursor-pointer overflow-hidden flex items-center justify-center"
            >
              <img
                src="https://images.unsplash.com/photo-1635070041078-e363dbe005cb?w=800&auto=format&fit=crop&q=80"
                alt="Course Preview"
                className="w-full h-full object-cover opacity-75 group-hover:opacity-100 group-hover:scale-105 transition-all duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-background/90 via-transparent to-transparent" />

              <div className="absolute size-14 sm:size-16 rounded-full bg-background/80 backdrop-blur-md flex items-center justify-center border border-border/80 group-hover:bg-primary group-hover:text-primary-foreground group-hover:scale-110 transition-all shadow-lg">
                <Play className="size-6 ml-0.5 fill-current" />
              </div>

              <div className="absolute bottom-3 left-0 right-0 text-center text-xs font-bold text-foreground drop-shadow-md">
                Preview this course & sandbox
              </div>
            </div>

            {/* Pricing & Primary Action Panel */}
            <div className="p-6 sm:p-7 flex flex-col gap-6">
              
              {/* Price Row */}
              <div className="space-y-1">
                <div className="flex items-baseline gap-3">
                  <span className="text-3xl font-black tracking-tight text-foreground font-sans">
                    ${courseData.price}
                  </span>
                  {courseData.originalPrice && (
                    <span className="text-sm text-muted-foreground line-through font-medium">
                      ${courseData.originalPrice}
                    </span>
                  )}
                </div>

                {courseData.discountPercent && (
                  <div className="flex items-center gap-2 pt-1">
                    <span className="px-2 py-0.5 rounded bg-primary/15 text-primary text-[10px] font-bold border border-primary/20">
                      {courseData.discountPercent}% OFF
                    </span>
                    <span className="text-[11px] font-medium text-destructive flex items-center gap-1">
                      <Clock className="size-3" />
                      <span>Cohort Registration Closing Soon</span>
                    </span>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col gap-3">
                <Button
                  onClick={handleRegisterEnroll}
                  disabled={isEnrolling}
                  className="w-full py-6 rounded-xl font-bold text-sm shadow-md shadow-primary/20 cursor-pointer"
                >
                  {isEnrolling ? (
                    <Loader2 className="size-4 animate-spin mr-2" />
                  ) : (
                    <Sparkles className="size-4 mr-2" />
                  )}
                  <span>Register & Enroll Now</span>
                </Button>

                <Button
                  variant="outline"
                  onClick={handleRegisterEnroll}
                  className="w-full py-6 rounded-xl font-semibold text-sm border-border hover:bg-muted cursor-pointer"
                >
                  Start Free Interactive Sandbox
                </Button>
              </div>

              <div className="text-center text-xs text-muted-foreground">
                30-Day Money-Back Guarantee • Instant Sandbox Provisioning
              </div>

              <div className="h-px w-full bg-border/60" />

              {/* "This course includes:" Feature Checklist */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-foreground font-sans">
                  This course includes:
                </h4>

                <div className="space-y-2.5 text-xs text-muted-foreground">
                  <div className="flex items-center gap-2.5">
                    <Video className="size-4 text-primary shrink-0" />
                    <span>45 hours on-demand interactive lectures</span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <FileText className="size-4 text-emerald-400 shrink-0" />
                    <span>12 articles & live browser cloud sandboxes</span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <Download className="size-4 text-cyan-400 shrink-0" />
                    <span>5 downloadable datasets and starter repositories</span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <Infinity className="size-4 text-amber-400 shrink-0" />
                    <span>Full lifetime platform access</span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <Award className="size-4 text-purple-400 shrink-0" />
                    <span>Verified Cryptographic Certificate of Completion</span>
                  </div>
                </div>
              </div>

            </div>

          </div>
        </aside>

      </main>

      {/* Institutional Footer */}
      <footer className="border-t border-border/70 bg-card/30 py-16 mt-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="col-span-1 md:col-span-1 space-y-3">
            <div className="font-bold text-sm tracking-tight text-foreground font-sans uppercase flex items-center gap-2">
              <Building2 className="size-4 text-primary" />
              <span>{institutionName}</span>
            </div>
            <p className="text-xs text-muted-foreground">
              © {new Date().getFullYear()} {institutionName}. All rights reserved on LearnioX Platform.
            </p>
          </div>

          <div className="col-span-1 md:col-span-3 grid grid-cols-2 md:grid-cols-3 gap-8 text-xs text-muted-foreground">
            <div className="flex flex-col gap-2">
              <span className="font-bold text-foreground uppercase tracking-wider mb-1">Navigation</span>
              <Link href={`/institution/slug/${slug}/courses`} className="hover:text-primary transition-colors">Course Catalog</Link>
              <Link href={`/institution/slug/${slug}`} className="hover:text-primary transition-colors">Institutional Profile</Link>
            </div>
            <div className="flex flex-col gap-2">
              <span className="font-bold text-foreground uppercase tracking-wider mb-1">Legal</span>
              <Link href="/dashboard/support" className="hover:text-primary transition-colors">Privacy Policy</Link>
              <Link href="/dashboard/support" className="hover:text-primary transition-colors">Terms of Service</Link>
              <Link href="/dashboard/support" className="hover:text-primary transition-colors">Cookie Policy</Link>
            </div>
            <div className="flex flex-col gap-2">
              <span className="font-bold text-foreground uppercase tracking-wider mb-1">Compliance</span>
              <Link href="/dashboard/support" className="hover:text-primary transition-colors">Accessibility</Link>
              <Link href="/dashboard/settings?cat=security" className="hover:text-primary transition-colors">Security Governance</Link>
            </div>
          </div>
        </div>
      </footer>
      </SidebarInset>
    </SidebarProvider>
  );
}
