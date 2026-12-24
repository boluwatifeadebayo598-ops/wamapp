/**
 * Notices can no longer be composed or browsed in the app (announcements happen in chats with @everyone).
 * The `notices` table stays as the store behind individual awards: standing commendations ("Commendation · <name>"),
 * certificates and private HR notes. Recipients see them as notifications (notify_notice_audience -> bell + push).
 */
import type { NoticeItem } from '../data/mock';
import { addNotice } from '../data/mock';
import { getAuthUserId, getMyProfile, hasLiveSession } from './session';
import { filterActiveUserIds, notifyUsers, sendExpoPush } from './push';
import { supabase, supabaseConfigured } from './supabase';

export type WriteResult = {
  ok: boolean;
  id?: string;
  usedLive: boolean;
  error?: string;
};

export type CreateNoticeInput = {
  title: string;
  body: string;
  audience: NoticeItem['audience'];
  audienceDetail?: string;
  accent?: NoticeItem['accent'];
  recipientIds?: string[];
  branchId?: string;
  pinned?: boolean;
  priority?: number;
};

function accentForAudience(audience: NoticeItem['audience']): NoticeItem['accent'] {
  if (audience === 'HOD only') return 'gold';
  if (audience === 'Dept') return 'danger';
  if (audience === 'Individual') return 'indigo';
  return 'teal';
}

/**
 * Bell + push for a freshly posted notice. The database resolves the audience
 * (`notify_notice_audience`, 035): only ACTIVE people inside the author's scope who match
 * Everyone / Dept / HOD only / Individual. Before 035 only Individual notices can notify.
 */
async function deliverNotice(
  noticeId: string,
  n: { title: string; body: string; audience: NoticeItem['audience']; recipientIds: string[] },
): Promise<void> {
  try {
    const { data, error } = await supabase.rpc('notify_notice_audience', { p_notice_id: noticeId });
    if (!error) {
      const tokens = ((data as { token: string | null }[] | null) ?? [])
        .map((r) => r.token)
        .filter((t): t is string => Boolean(t));
      await sendExpoPush({
        tokens,
        title: n.title,
        body: n.body.slice(0, 140),
        data: { noticeId, type: 'notice' },
      });
      return;
    }
    if (n.audience === 'Individual' && n.recipientIds.length) {
      const ids = await filterActiveUserIds(n.recipientIds);
      if (ids.length) {
        await notifyUsers({
          userIds: ids,
          kind: 'notice',
          title: n.title,
          body: n.body.slice(0, 140),
          data: { noticeId, type: 'notice' },
        });
      }
    }
  } catch (err) {
    console.warn('notice delivery', err);
  }
}

export async function createNotice(input: CreateNoticeInput): Promise<WriteResult> {
  const accent = input.accent ?? accentForAudience(input.audience);

  if (supabaseConfigured && (await hasLiveSession())) {
    const profile = await getMyProfile();
    const uid = await getAuthUserId();
    if (!uid || !profile?.org_id) {
      return {
        ok: false,
        usedLive: true,
        error: 'Profile missing org. Ask an admin to set your org_id.',
      };
    }

    const { data, error } = await supabase
      .from('notices')
      .insert({
        org_id: profile.org_id,
        title: input.title.trim(),
        body: input.body.trim(),
        audience: input.audience,
        audience_detail: input.audienceDetail?.trim() || null,
        accent,
        pinned: input.pinned ?? false,
        priority: input.priority ?? 0,
        branch_id: input.branchId ?? profile.branch_id ?? null,
        recipient_ids: input.recipientIds ?? [],
        created_by: uid,
      })
      .select('id')
      .single();

    if (error) return { ok: false, usedLive: true, error: error.message };

    void deliverNotice(data.id as string, {
      title: input.title.trim(),
      body: input.body.trim(),
      audience: input.audience,
      recipientIds: input.recipientIds ?? [],
    });

    return { ok: true, usedLive: true, id: data.id as string };
  }

  const id = `n-${Date.now()}`;
  addNotice({
    id,
    title: input.title.trim(),
    body: input.body.trim(),
    audience: input.audience,
    audienceDetail: input.audienceDetail,
    at: 'Just now',
    accent,
  });
  return { ok: true, usedLive: false, id };
}
