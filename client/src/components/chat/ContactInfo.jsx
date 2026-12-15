import { useEffect, useState } from 'react';
import { X, Bell, BellOff, Eraser, Trash2, LogOut, UserPlus, Camera, Pencil, Check, Crown, MessageCircle, ShieldCheck, UserMinus, FileText, Image as ImageIcon, Users, Phone, Video, AtSign, Ban, Flag } from 'lucide-react';
import { useChatActions } from '../../context/ChatContext';
import { useAuth } from '../../context/AuthContext';
import { useUI } from '../../context/UIContext';
import { useCall } from '../../context/CallContext';
import { useIsMobile } from '../../hooks';
import { conversationApi, groupApi, userApi } from '../../services/api';
import { Avatar, Button, IconButton, Menu, Modal, Toggle, inputCls } from '../common/ui';
import UserPicker from '../groups/UserPicker';
import { formatBytes, lastSeenText } from '../../utils/format';

function EditableText({ value, onSave, multiline, placeholder, canEdit, className = '' }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value || '');
  useEffect(() => setText(value || ''), [value]);
  if (!editing)
    return (
      <div className={`group flex items-start gap-2 ${className}`}>
        <div className={`min-w-0 flex-1 break-words whitespace-pre-wrap ${!value ? 'text-ink-2 italic' : ''}`}>{value || placeholder}</div>
        {canEdit && <IconButton icon={Pencil} label="Edit" size={16} onClick={() => setEditing(true)} className="h-8 w-8" />}
      </div>
    );
  const Input = multiline ? 'textarea' : 'input';
  return (
    <div className="flex items-start gap-2">
      <Input value={text} onChange={(e) => setText(e.target.value)} autoFocus rows={3} maxLength={multiline ? 500 : 60} className={`${inputCls} resize-none`} />
      <IconButton
        icon={Check}
        label="Save"
        onClick={async () => {
          if (await onSave(text.trim())) setEditing(false);
        }}
      />
    </div>
  );
}

const Section = ({ children, className = '' }) => <div className={`bg-panel px-6 py-4 ${className}`}>{children}</div>;
const Action = ({ icon: Icon, label, danger, onClick }) => (
  <button onClick={onClick} className={`flex w-full items-center gap-6 px-6 py-3.5 text-left hover:bg-hover ${danger ? 'text-danger' : ''}`}>
    <Icon size={20} className={danger ? '' : 'text-icon'} /> {label}
  </button>
);

export default function ContactInfo({ conversation: c }) {
  const chat = useChatActions();
  const { user, setUser } = useAuth();
  const ui = useUI();
  const { startCall } = useCall();
  const isMobile = useIsMobile();
  const [media, setMedia] = useState(null);
  const [tab, setTab] = useState('media');
  const [profile, setProfile] = useState(null);
  const [adding, setAdding] = useState(false);
  const [newMembers, setNewMembers] = useState([]);
  const isGroup = c.type === 'group';
  const isAdmin = c.admins?.includes(user.id);
  const canEditInfo = isGroup && (isAdmin || !c.settings?.onlyAdminsCanEdit);
  const other = !isGroup ? c.participants.find((p) => p.id === c.otherUserId) : null;

  useEffect(() => {
    conversationApi.media(c.id).then((r) => setMedia(r.messages)).catch(() => setMedia([]));
    if (other) userApi.get(other.id).then((r) => setProfile(r.user)).catch(() => {});
  }, [c.id, other?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn, okMsg) => {
    try {
      const r = await fn();
      if (r?.conversation) chat.upsertConversation(r.conversation);
      if (okMsg) ui.success(okMsg);
      return true;
    } catch (err) {
      ui.error(err.message);
      return false;
    }
  };

  const close = () => chat.setInfoOpen(false);
  const blocked = Boolean(other && user.blockedIds?.includes(other.id));

  const blockContact = async () => {
    if (!(await ui.confirm({ title: `Block ${other.name}?`, message: 'Blocked contacts can no longer message you.', confirmLabel: 'Block', danger: true }))) return;
    try {
      const r = await userApi.block(other.id);
      setUser(r.user);
      ui.success('Contact blocked');
    } catch (err) {
      ui.error(err.message);
    }
  };

  const unblockContact = async () => {
    try {
      const r = await userApi.unblock(other.id);
      setUser(r.user);
      ui.success('Contact unblocked');
    } catch (err) {
      ui.error(err.message);
    }
  };

  const reportContact = async () => {
    const reason = await ui.confirm({
      title: `Report ${other.name}?`,
      message: 'The Chatly team will review this report. This is confidential.',
      options: [
        { label: 'Spam', value: 'spam' },
        { label: 'Abuse', value: 'abuse' },
        { label: 'Harassment', value: 'harassment' },
        { label: 'Other', value: 'other' },
      ],
    });
    if (!reason) return;
    try {
      await userApi.report(other.id, { reason });
      ui.success('Report sent. Thank you for helping keep Chatly safe.');
    } catch (err) {
      ui.error(err.message);
    }
  };
  const visual = (media || []).filter((m) => m.type === 'image' || m.type === 'video');
  const docs = (media || []).filter((m) => m.type === 'document' || m.type === 'audio');
  const members = [...c.participants].sort((a, b) => (a.id === user.id ? -1 : b.id === user.id ? 1 : (c.admins.includes(b.id) ? 1 : 0) - (c.admins.includes(a.id) ? 1 : 0)));


  const content = (
    <div className="flex h-full flex-col bg-panel-2">
      <header className="flex h-[60px] shrink-0 items-center gap-4 bg-panel px-4 md:h-[64px]">
        <IconButton icon={X} label="Close" onClick={close} />
        <h2 className="text-[16px] font-medium">{isGroup ? 'Group info' : 'Contact info'}</h2>
      </header>
      <div className="flex-1 space-y-2 overflow-y-auto">
        <Section className="flex flex-col items-center text-center">
          {isGroup ? (
            <label className={`relative ${canEditInfo ? 'cursor-pointer' : ''}`}>
              <Avatar name={c.name} src={c.avatar?.url} group={!c.avatar} size={180} />
              {canEditInfo && (
                <>
                  <span className="absolute right-3 bottom-3 grid h-10 w-10 place-items-center rounded-full bg-brand text-white shadow">
                    <Camera size={18} />
                  </span>
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => e.target.files?.[0] && run(() => groupApi.update(c.id, {}, e.target.files[0]), 'Group icon updated')} />
                </>
              )}
            </label>
          ) : (
            <Avatar user={other} src={other?.avatar?.url} size={180} />
          )}
          <div className="mt-4 w-full">
            {isGroup ? (
              <EditableText value={c.name} canEdit={canEditInfo} className="justify-center text-2xl" onSave={(name) => name && run(() => groupApi.update(c.id, { name }), 'Group name updated')} />
            ) : (
              <h3 className="text-2xl">{c.name}</h3>
            )}
            <p className="mt-1 text-ink-2">{isGroup ? `Group · ${c.participants.length} members` : profile?.phone || `@${other?.username}`}</p>
            {!isGroup && <p className="mt-0.5 text-sm text-ink-2">{lastSeenText(other)}</p>}
          </div>
          {!isGroup && (
            <div className="mt-4 flex gap-3">
              <button onClick={() => startCall(c, 'voice')} className="flex w-24 flex-col items-center gap-1 rounded-xl border border-line py-3 text-sm text-brand hover:bg-hover">
                <Phone size={20} /> Voice
              </button>
              <button onClick={() => startCall(c, 'video')} className="flex w-24 flex-col items-center gap-1 rounded-xl border border-line py-3 text-sm text-brand hover:bg-hover">
                <Video size={20} /> Video
              </button>
            </div>
          )}
        </Section>

        <Section>
          <div className="mb-1 text-sm text-ink-2">{isGroup ? 'Description' : 'About'}</div>
          {isGroup ? (
            <EditableText value={c.description} multiline canEdit={canEditInfo} placeholder="Add group description" onSave={(description) => run(() => groupApi.update(c.id, { description }), 'Description updated')} />
          ) : (
            <p className="text-[15px]">{profile?.about ?? <span className="text-ink-2 italic">Hidden</span>}</p>
          )}
          {!isGroup && profile?.username && (
            <p className="mt-3 flex items-center gap-2 text-sm text-ink-2">
              <AtSign size={14} /> {profile.username}
            </p>
          )}
        </Section>

        <Section>
          <div className="mb-3 flex gap-2">
            {[
              { id: 'media', label: `Media (${visual.length})`, icon: ImageIcon },
              { id: 'docs', label: `Docs (${docs.length})`, icon: FileText },
            ].map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)} className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-sm ${tab === t.id ? 'bg-brand/15 text-brand-dark dark:text-accent' : 'text-ink-2 hover:bg-hover'}`}>
                <t.icon size={14} /> {t.label}
              </button>
            ))}
          </div>
          {media === null ? (
            <p className="text-sm text-ink-2">Loading…</p>
          ) : tab === 'media' ? (
            visual.length ? (
              <div className="grid grid-cols-3 gap-1">
                {visual.slice(0, 30).map((m) => (
                  <button key={m.id} onClick={() => chat.jumpTo(c.id, m.id).then(() => isMobile && close())} className="aspect-square overflow-hidden rounded bg-panel-2">
                    {m.type === 'image' ? <img src={m.media.thumbnailUrl || m.media.url} alt="" className="h-full w-full object-cover" loading="lazy" /> : <video src={m.media.url} preload="metadata" className="h-full w-full object-cover" />}
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-sm text-ink-2">No photos or videos yet</p>
            )
          ) : docs.length ? (
            docs.map((m) => (
              <a key={m.id} href={m.media.url} download={m.media.fileName} className="flex items-center gap-3 rounded-lg py-2 hover:bg-hover">
                <FileText size={28} className="text-sky-600" />
                <div className="min-w-0">
                  <div className="truncate text-sm">{m.media.fileName}</div>
                  <div className="text-xs text-ink-2">{formatBytes(m.media.size)}</div>
                </div>
              </a>
            ))
          ) : (
            <p className="text-sm text-ink-2">No documents yet</p>
          )}
        </Section>

        <div className="bg-panel">
          <Toggle
            label="Mute notifications"
            checked={c.muted}
            onChange={(on) => run(() => (on ? conversationApi.action(c.id, 'mute', { muteHours: 0 }) : conversationApi.action(c.id, 'unmute')), on ? 'Muted' : 'Unmuted')}
          />
          {isGroup && isAdmin && (
            <>
              <Toggle label="Only admins can send messages" checked={c.settings?.onlyAdminsCanSend} onChange={(v) => run(() => groupApi.update(c.id, { onlyAdminsCanSend: v }))} />
              <Toggle label="Only admins can edit group info" checked={c.settings?.onlyAdminsCanEdit} onChange={(v) => run(() => groupApi.update(c.id, { onlyAdminsCanEdit: v }))} />
            </>
          )}
        </div>

        {isGroup && (
          <div className="bg-panel py-2">
            <div className="flex items-center justify-between px-6 py-2 text-sm text-ink-2">
              <span className="flex items-center gap-2">
                <Users size={16} /> {c.participants.length} members
              </span>
            </div>
            {isAdmin && <Action icon={UserPlus} label="Add members" onClick={() => setAdding(true)} />}
            {members.map((m) => {
              const admin = c.admins.includes(m.id);
              const me = m.id === user.id;
              const items = me
                ? []
                : [
                    { label: `Message ${m.name.split(' ')[0]}`, icon: MessageCircle, onClick: () => chat.startPrivateChat(m.id) },
                    isAdmin && !admin && { label: 'Make group admin', icon: ShieldCheck, onClick: () => run(() => groupApi.promote(c.id, m.id), `${m.name} is now an admin`) },
                    isAdmin && admin && { label: 'Dismiss as admin', icon: Crown, onClick: () => run(() => groupApi.demote(c.id, m.id)) },
                    isAdmin && {
                      label: `Remove ${m.name.split(' ')[0]}`,
                      icon: UserMinus,
                      danger: true,
                      onClick: async () => (await ui.confirm({ title: `Remove ${m.name}?`, confirmLabel: 'Remove', danger: true })) && run(() => groupApi.removeMember(c.id, m.id), 'Member removed'),
                    },
                  ];
              const row = (
                <div className="flex w-full cursor-pointer items-center gap-3 px-6 py-2.5 text-left hover:bg-hover">
                  <Avatar user={m} size={40} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{me ? 'You' : m.name}</div>
                    <div className="truncate text-[13px] text-ink-2">{m.about || `@${m.username}`}</div>
                  </div>
                  {admin && <span className="rounded bg-brand/15 px-1.5 py-0.5 text-[11px] text-brand-dark dark:text-accent">Group admin</span>}
                </div>
              );
              return me ? <div key={m.id}>{row}</div> : <Menu key={m.id} className="w-full" align="left" trigger={row} items={items} />;
            })}
          </div>
        )}

        <div className="bg-panel py-2">
          <Action icon={Eraser} label="Clear chat" onClick={async () => (await ui.confirm({ title: 'Clear this chat?', confirmLabel: 'Clear', danger: true })) && chat.chatAction(c.id, 'clear').catch((e) => ui.error(e.message))} />
          {isGroup ? (
            <Action
              icon={LogOut}
              label="Exit group"
              danger
              onClick={async () => {
                if (!(await ui.confirm({ title: `Exit "${c.name}"?`, confirmLabel: 'Exit group', danger: true }))) return;
                if (await run(() => groupApi.leave(c.id))) chat.removeConversation(c.id);
              }}
            />
          ) : (
            <>
              <Action
                icon={Trash2}
                label="Delete chat"
                danger
                onClick={async () => {
                  if (!(await ui.confirm({ title: 'Delete this chat?', confirmLabel: 'Delete', danger: true }))) return;
                  chat.chatAction(c.id, 'delete').catch((e) => ui.error(e.message));
                }}
              />
              {blocked ? (
                <Action icon={Ban} label="Unblock contact" onClick={unblockContact} />
              ) : (
                <Action icon={Ban} label={`Block ${other?.name?.split(' ')[0] || 'contact'}`} danger onClick={blockContact} />
              )}
              <Action icon={Flag} label="Report contact" danger onClick={reportContact} />
            </>
          )}
          {c.muted ? <Action icon={Bell} label="Unmute" onClick={() => run(() => conversationApi.action(c.id, 'unmute'))} /> : <Action icon={BellOff} label="Mute" onClick={() => run(() => conversationApi.action(c.id, 'mute', { muteHours: 8 }), 'Muted for 8 hours')} />}
        </div>
        <div className="h-6" />
      </div>

      <Modal
        open={adding}
        onClose={() => setAdding(false)}
        title="Add members"
        padded={false}
        footer={
          <Button
            disabled={!newMembers.length}
            onClick={async () => {
              if (await run(() => groupApi.addMembers(c.id, newMembers), 'Members added')) {
                setAdding(false);
                setNewMembers([]);
              }
            }}
          >
            Add {newMembers.length || ''}
          </Button>
        }
      >
        <div className="flex h-[60vh] flex-col pt-3">
          <UserPicker selected={newMembers} onChange={setNewMembers} exclude={c.participants.map((p) => p.id)} />
        </div>
      </Modal>
    </div>
  );

  // Side drawer on large screens, full-screen overlay on small ones
  return <aside className="fixed inset-0 z-30 w-full border-l border-line bg-panel-2 xl:static xl:z-auto xl:w-[380px] xl:shrink-0">{content}</aside>;
}
