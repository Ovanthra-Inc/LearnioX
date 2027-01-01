'use client';

import React, { useRef, useEffect } from 'react';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  Volume2,
  Settings2,
  ShieldCheck,
  User,
  Sparkles,
} from 'lucide-react';
import { useClassroomMedia } from '@/hooks/useClassroomMedia';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface PreJoinLobbyProps {
  classroomTitle: string;
  courseTitle?: string;
  isLive: boolean;
  role: string;
  onJoin: () => void;
  media: ReturnType<typeof useClassroomMedia>;
}

export function PreJoinLobby({
  classroomTitle,
  courseTitle,
  isLive,
  role,
  onJoin,
  media,
}: PreJoinLobbyProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (videoRef.current && media.localStream && media.isCameraOn) {
      videoRef.current.srcObject = media.localStream;
    }
  }, [media.localStream, media.isCameraOn]);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-4 sm:p-6">
      {/* Header Info */}
      <div className="max-w-xl w-full text-center mb-6 space-y-2">
        {courseTitle && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-border bg-card text-xs font-medium text-muted-foreground">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            {courseTitle}
          </div>
        )}
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
          {classroomTitle}
        </h1>
        <p className="text-sm text-muted-foreground">
          Check your audio, video, and device permissions before entering the classroom.
        </p>
      </div>

      {/* Main Green Room Card */}
      <div className="max-w-2xl w-full rounded-xl bg-card border border-border shadow-xl overflow-hidden">
        {/* Video Preview Stage */}
        <div className="relative aspect-video bg-muted flex items-center justify-center border-b border-border">
          {media.isCameraOn ? (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover transform -scale-x-100"
            />
          ) : (
            <div className="flex flex-col items-center gap-3 text-muted-foreground">
              <div className="w-20 h-20 rounded-full border border-border bg-card flex items-center justify-center text-muted-foreground">
                <User className="w-10 h-10" />
              </div>
              <span className="text-xs font-medium uppercase tracking-wider">Camera is Turned Off</span>
            </div>
          )}

          {/* Role Badge */}
          <div className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-background/85 backdrop-blur-sm border border-border text-[10px] font-semibold tracking-wider uppercase text-emerald-700 dark:text-emerald-400">
            {role === 'HOST' || role === 'INSTRUCTOR' ? 'Host / Instructor' : 'Student Learner'}
          </div>

          {/* Mic Level Meter */}
          {media.isMicOn && (
            <div className="absolute bottom-3 left-3 flex items-center gap-2 px-2.5 py-1.5 bg-background/85 backdrop-blur-sm border border-border rounded-lg">
              <Mic className="w-3.5 h-3.5 text-emerald-500" />
              <div className="w-16 h-1.5 bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-75"
                  style={{ width: `${media.audioLevel}%` }}
                />
              </div>
            </div>
          )}

          {/* Controls Overlay */}
          <div className="absolute bottom-3 right-3 flex items-center gap-2">
            <button
              onClick={media.toggleMic}
              type="button"
              className={`p-2.5 rounded-lg transition-colors border cursor-pointer ${
                media.isMicOn
                  ? 'bg-background/90 border-border text-foreground hover:bg-secondary'
                  : 'bg-destructive/15 border-destructive/40 text-destructive hover:bg-destructive/25'
              }`}
              title={media.isMicOn ? 'Mute Microphone' : 'Turn on Microphone'}
            >
              {media.isMicOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            </button>
            <button
              onClick={media.toggleCamera}
              type="button"
              className={`p-2.5 rounded-lg transition-colors border cursor-pointer ${
                media.isCameraOn
                  ? 'bg-background/90 border-border text-foreground hover:bg-secondary'
                  : 'bg-destructive/15 border-destructive/40 text-destructive hover:bg-destructive/25'
              }`}
              title={media.isCameraOn ? 'Turn off Camera' : 'Turn on Camera'}
            >
              {media.isCameraOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
            </button>
            <button
              onClick={media.playSpeakerTestSound}
              type="button"
              className="p-2.5 rounded-lg bg-background/90 border border-border text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
              title="Test Speakers (Plays chime)"
            >
              <Volume2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Device Selectors & Join Action */}
        <div className="p-6 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            {/* Camera Select */}
            <div className="space-y-1.5">
              <label className="text-muted-foreground font-semibold uppercase tracking-wider block">Camera</label>
              <Select
                value={media.selectedVideoId || undefined}
                onValueChange={media.setSelectedVideoId}
                disabled={media.videoDevices.length === 0}
              >
                <SelectTrigger className="w-full rounded-lg">
                  <SelectValue placeholder="No camera detected" />
                </SelectTrigger>
                <SelectContent>
                  {media.videoDevices.map((d) => (
                    <SelectItem key={d.deviceId} value={d.deviceId}>
                      {d.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Mic Select */}
            <div className="space-y-1.5">
              <label className="text-muted-foreground font-semibold uppercase tracking-wider block">Microphone</label>
              <Select
                value={media.selectedAudioId || undefined}
                onValueChange={media.setSelectedAudioId}
                disabled={media.audioDevices.length === 0}
              >
                <SelectTrigger className="w-full rounded-lg">
                  <SelectValue placeholder="No microphone detected" />
                </SelectTrigger>
                <SelectContent>
                  {media.audioDevices.map((d) => (
                    <SelectItem key={d.deviceId} value={d.deviceId}>
                      {d.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="pt-3 border-t border-border flex items-center justify-between">
            <div className="text-xs text-muted-foreground font-medium">
              Status:{' '}
              <span className={isLive ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-amber-700 dark:text-amber-400 font-semibold'}>
                {isLive ? '● Class is Live' : '○ Scheduled'}
              </span>
            </div>

            <button
              onClick={onJoin}
              type="button"
              className="rounded-lg px-6 py-2.5 bg-primary text-primary-foreground text-xs uppercase tracking-wider font-bold hover:bg-primary/90 transition-colors shadow-sm cursor-pointer active:translate-y-0.5"
            >
              {role === 'HOST' || role === 'INSTRUCTOR' ? 'Start Classroom' : 'Join Classroom'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
