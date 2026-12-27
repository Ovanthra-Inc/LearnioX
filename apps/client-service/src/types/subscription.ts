export type PlatformPlanCode = 'STARTER' | 'PRO' | 'SCALE' | 'ENTERPRISE';

export interface PlanEntitlement {
  id: string;
  feature_key: string;
  value_type: 'BOOLEAN' | 'NUMERIC';
  numeric_quota: number;
  boolean_flag: boolean;
}

export interface PlatformPlan {
  id: string;
  code: PlatformPlanCode;
  name: string;
  description?: string;
  monthly_price: number;
  yearly_price: number;
  currency: string;
  transaction_fee_percent: number;
  is_active: boolean;
  sort_order: number;
  entitlements: PlanEntitlement[];
}

export interface PlatformSubscription {
  id: string;
  institution_id: string;
  plan_id: string;
  status: 'ACTIVE' | 'TRIALING' | 'PAST_DUE' | 'CANCELLED' | 'EXPIRED';
  billing_cycle: 'MONTHLY' | 'YEARLY';
  current_period_start: string;
  current_period_end?: string;
  cancel_at_period_end: boolean;
  cancelled_at?: string;
  provider: string;
  plan?: PlatformPlan;
}

export interface TenantUsageMetric {
  metric_key: string;
  name: string;
  used: number;
  quota: number; // -1 for unlimited
  remaining: number;
  percentage: number;
  unit: string;
}

export interface TenantSubscriptionOverview {
  subscription?: PlatformSubscription;
  plan: PlatformPlan;
  metrics: TenantUsageMetric[];
  features: Record<string, boolean>;
}

export interface SubscriptionCheckoutRequest {
  plan_code: PlatformPlanCode;
  billing_cycle: 'MONTHLY' | 'YEARLY';
  provider?: 'MOCK' | 'STRIPE' | 'RAZORPAY';
  success_url?: string;
  cancel_url?: string;
}

export interface SubscriptionCheckoutResponse {
  subscription?: PlatformSubscription;
  checkout_url?: string;
  session_id?: string;
  payment_id?: string;
  order_id?: string;
  provider?: 'MOCK' | 'STRIPE' | 'RAZORPAY' | 'FREE';
  key_id?: string;
  client_secret?: string;
  amount?: number;
  currency?: string;
  status: string;
  message: string;
}

export interface SubscriptionPaymentVerificationRequest {
  payment_id: string;
  provider_payment_id: string;
  provider_order_id?: string;
  signature?: string;
}
