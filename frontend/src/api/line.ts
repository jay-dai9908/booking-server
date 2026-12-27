import api from './axios';

export interface LineOverviewDto {
  has_token: boolean;
  has_channel_secret: boolean;
  line_messaging_token_masked: string;
  line_channel_secret_masked: string;
  line_automation_master_enabled: boolean;
  line_auto_push_enabled: boolean;
  line_auto_reply_enabled: boolean;
  line_postback_enabled: boolean;
  line_card_theme: Record<string, string>;
  line_card_theme_raw: Record<string, string> | null;
  card_theme_presets: Array<Record<string, unknown>>;
  line_auto_notify_booking: boolean;
  line_auto_notify_cancel: boolean;
  line_auto_reminder_regular: boolean;
  line_auto_reminder_self: boolean;
  line_skip_staff_auto_notify: boolean;
  line_media_retention_days: number;
  line_last_webhook_at: string | null;
  store_latitude: number | null;
  store_longitude: number | null;
  store_address: string;
  store_hours_text: string;
  auto_reply_active_count: number;
  active_auto_replies_count: number;
  active_quick_replies_count: number;
  active_templates_count: number;
  total_templates_count: number;
  webhook_url: string;
  public_https_origin: string | null;
  upcoming_reminder_counts: { regular: number; self: number };
  unread_total: number;
  monthly_stats: {
    month_start: string;
    push_sent: number;
    reply_sent: number;
    failed: number;
    skipped_staff: number;
    skipped_disabled: number;
  };
  media_stats: Record<string, unknown>;
}

export interface LineConversationDto {
  id: number;
  line_user_id: string;
  user_id?: number | null;
  display_name?: string | null;
  picture_url?: string | null;
  is_following: boolean;
  last_message_at?: string | null;
  last_message_preview?: string | null;
  unread_count: number;
  can_free_reply?: boolean;
  reply_remaining_seconds?: number;
  user?: Record<string, unknown> | null;
}

export async function getLineOverview(): Promise<LineOverviewDto> {
  const res = await api.get<LineOverviewDto>('/line/admin/overview');
  return res.data;
}

export async function listLineConversations(params?: {
  filter?: string;
  q?: string;
  unread_only?: string;
}): Promise<{ conversations: LineConversationDto[]; matched_users: Array<Record<string, unknown>> }> {
  const res = await api.get<{ conversations: LineConversationDto[]; matched_users: Array<Record<string, unknown>> }>(
    '/line/admin/conversations',
    params ? { params } : undefined
  );
  return res.data;
}

export async function openLineConversationForUser(userId: number): Promise<{
  ok: boolean;
  conversation: LineConversationDto;
}> {
  const res = await api.post<{ ok: boolean; conversation: LineConversationDto }>('/line/admin/conversations/open', {
    user_id: userId
  });
  return res.data;
}

export async function getLineConversationMessages(convId: number): Promise<Record<string, unknown>> {
  const res = await api.get<Record<string, unknown>>(`/line/admin/conversations/${convId}/messages`);
  return res.data;
}

export async function markLineConversationRead(convId: number): Promise<{ ok: boolean }> {
  const res = await api.post<{ ok: boolean }>(`/line/admin/conversations/${convId}/read`);
  return res.data;
}

export async function markLineConversationUnread(convId: number): Promise<{ ok: boolean; unread_count: number }> {
  const res = await api.post<{ ok: boolean; unread_count: number }>(`/line/admin/conversations/${convId}/unread`);
  return res.data;
}

export async function markAllLineConversationsRead(): Promise<{ ok: boolean; updated_count: number }> {
  const res = await api.post<{ ok: boolean; updated_count: number }>('/line/admin/conversations/read-all');
  return res.data;
}

export async function replyLineConversation(
  convId: number,
  payload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>(`/line/admin/conversations/${convId}/reply`, payload);
  return res.data;
}

export async function sendBookingCardToConversation(
  convId: number,
  payload: { booking_ref: string; card_type: 'confirm' | 'self_checkin' | 'reminder_1d' | 'prepay' }
): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>(
    `/line/admin/conversations/${convId}/send-booking-card`,
    payload
  );
  return res.data;
}

export async function listLineMessageLogs(params?: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await api.get<Record<string, unknown>>('/line/admin/logs', params ? { params } : undefined);
  return res.data;
}

export async function listLineAssets(category?: string): Promise<Record<string, unknown>> {
  const res = await api.get<Record<string, unknown>>('/line/admin/assets', category ? { params: { category } } : undefined);
  return res.data;
}

export async function createLineAsset(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>('/line/admin/assets', payload);
  return res.data;
}

export async function deleteLineAsset(id: number): Promise<{ ok: boolean }> {
  const res = await api.delete<{ ok: boolean }>(`/line/admin/assets/${id}`);
  return res.data;
}

export async function listLineTemplates(): Promise<Record<string, unknown>> {
  const res = await api.get<Record<string, unknown>>('/line/admin/templates');
  return res.data;
}

export async function updateLineTemplate(key: string, draft: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await api.put<Record<string, unknown>>(`/line/admin/templates/${encodeURIComponent(key)}`, draft);
  return res.data;
}

export async function resetLineTemplate(key: string): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>(`/line/admin/templates/${encodeURIComponent(key)}/reset`);
  return res.data;
}

export async function testLineTemplate(key: string, payload: { user_id: number; draft_override?: Record<string, unknown> | null }): Promise<{ ok: boolean }> {
  const res = await api.post<{ ok: boolean }>(`/line/admin/templates/${encodeURIComponent(key)}/test`, payload);
  return res.data;
}

export async function listLineQuickReplies(activeOnly = false): Promise<Record<string, unknown>> {
  const res = await api.get<Record<string, unknown>>(
    '/line/admin/quick-replies',
    activeOnly ? { params: { active_only: 'true' } } : undefined
  );
  return res.data;
}

export async function createLineQuickReply(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>('/line/admin/quick-replies', payload);
  return res.data;
}

export async function updateLineQuickReply(id: number, payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await api.put<Record<string, unknown>>(`/line/admin/quick-replies/${id}`, payload);
  return res.data;
}

export async function deleteLineQuickReply(id: number): Promise<{ ok: boolean }> {
  const res = await api.delete<{ ok: boolean }>(`/line/admin/quick-replies/${id}`);
  return res.data;
}

export async function purgeLineMedia(): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>('/line/admin/media/purge');
  return res.data;
}

export async function listLineAutoReplies(): Promise<Record<string, unknown>> {
  const res = await api.get<Record<string, unknown>>('/line/admin/auto-replies');
  return res.data;
}

export async function createLineAutoReply(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>('/line/admin/auto-replies', payload);
  return res.data;
}

export async function updateLineAutoReply(id: number, payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await api.put<Record<string, unknown>>(`/line/admin/auto-replies/${id}`, payload);
  return res.data;
}

export async function deleteLineAutoReply(id: number): Promise<{ ok: boolean }> {
  const res = await api.delete<{ ok: boolean }>(`/line/admin/auto-replies/${id}`);
  return res.data;
}

export async function seedDefaultLineAutoReplies(): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>('/line/admin/auto-replies/seed-defaults');
  return res.data;
}

export async function simulateLineAutoReply(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await api.post<Record<string, unknown>>('/line/admin/auto-replies/simulate', payload);
  return res.data;
}
