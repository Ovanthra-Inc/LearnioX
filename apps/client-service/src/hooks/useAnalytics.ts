'use client';

import { useCallback } from 'react';
import { analytics } from '@/lib/analytics';

export function useAnalytics(tenantId?: string) {
  const track = useCallback(
    (eventName: string, properties: Record<string, any> = {}) => {
      analytics.track(eventName, properties, { tenantId });
    },
    [tenantId]
  );

  const trackCourseView = useCallback(
    (courseId: string, courseTitle?: string, price?: number) => {
      track('course_viewed', { course_id: courseId, course_title: courseTitle, price });
    },
    [track]
  );

  const trackCheckoutStart = useCallback(
    (courseId: string, amount: number, couponCode?: string) => {
      track('checkout_started', {
        course_id: courseId,
        amount,
        coupon_code: couponCode,
      });
    },
    [track]
  );

  const trackPaymentSuccess = useCallback(
    (purchaseId: string, courseId: string, amount: number, paymentProvider: string) => {
      track('payment_succeeded', {
        purchase_id: purchaseId,
        course_id: courseId,
        amount,
        payment_provider: paymentProvider,
      });
    },
    [track]
  );

  const trackLessonStart = useCallback(
    (lessonId: string, courseId: string, lessonTitle?: string) => {
      track('lesson_started', {
        lesson_id: lessonId,
        course_id: courseId,
        lesson_title: lessonTitle,
      });
    },
    [track]
  );

  const trackLessonComplete = useCallback(
    (lessonId: string, courseId: string, durationSeconds?: number) => {
      track('lesson_completed', {
        lesson_id: lessonId,
        course_id: courseId,
        duration_seconds: durationSeconds,
      });
    },
    [track]
  );

  const trackAssessmentSubmit = useCallback(
    (quizId: string, score: number, totalMarks: number, passed: boolean) => {
      track('assessment_submitted', {
        quiz_id: quizId,
        score,
        total_marks: totalMarks,
        passed,
      });
    },
    [track]
  );

  return {
    track,
    trackCourseView,
    trackCheckoutStart,
    trackPaymentSuccess,
    trackLessonStart,
    trackLessonComplete,
    trackAssessmentSubmit,
  };
}
