import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { User, Lock, Bell, Palette, KeyRound, LogOut, ChevronRight, Camera, Trash2, Shield, Info, Monitor, Sun, Moon, Check } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useUI } from '../../context/UIContext';
import { useNotifications } from '../../context/NotificationContext';
import { authApi, userApi } from '../../services/api';
import { Avatar, Button, Field, SectionHeader, Toggle, inputCls } from '../common/ui';
import { WALLPAPERS } from '../../config';

function Row({ icon: Icon, title, subtitle, onClick, danger }) {
  return (
    <button onClick={onClick} className={`flex w-full items-center gap-5 px-6 py-4 text-left hover:bg-hover ${danger ? 'text-danger' : ''}`}>
      <Icon size={22} className={danger ? '' : 'text-icon'} />
      <div className="min-w-0 flex-1 border-b border-line pb-4 -mb-4">
        <div className="text-[16px]">{title}</div>
        {subtitle && <div className="truncate text-[13px] text-ink-2">{subtitle}</div>}
      </div>
      {!danger && <ChevronRight size={18} className="text-ink-2" />}
    </button>
  );
}

function useSave() {
  const { setUser } = useAuth();
  const ui = useUI();
  return async (fn, msg) => {
    try {
      const r = await fn();
      if (r?.user) setUser(r.user);
      if (msg) ui.success(msg);
      return true;
    } catch (err) {
      ui.error(err.message);
      return false;
    }
  };
}

function ProfileSettings() {
  const { user } = useAuth();
  const save = useSave();
  const { register, handleSubmit, formState } = useForm({
    defaultValues: { name: user.name, about: user.about, username: user.username, email: user.email, phone: user.phone },
  });
  const onSubmit = (values) => save(() => userApi.update(values), 'Profile saved');

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col items-center gap-3">
        <label className="relative cursor-pointer" title="Change profile photo">
          <Avatar user={user} src={user.avatar?.url} size={170} />
          <span className="absolute right-3 bottom-3 grid h-11 w-11 place-items-center rounded-full bg-brand text-white shadow">
            <Camera size={20} />
          </span>
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => e.target.files?.[0] && save(() => userApi.updateAvatar(e.target.files[0]), 'Profile photo updated')} />
        </label>
        {user.avatar && (
          <button onClick={() => save(() => userApi.removeAvatar(), 'Photo removed')} className="flex items-center gap-1 text-sm text-danger">
            <Trash2 size={14} /> Remove photo
          </button>
        )}
      </div>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <Field label="Name" error={formState.errors.name?.message}>
          <input className={inputCls} maxLength={50} {...register('name', { required: 'Name is required' })} />
        </Field>
        <Field label="About">
          <input className={inputCls} maxLength={140} {...register('about')} />
        </Field>
        <Field label="Username" error={formState.errors.username?.message}>
          <input className={inputCls} {...register('username', { pattern: { value: /^[a-z0-9_.]{3,24}$/, message: '3–24 lowercase letters, numbers, _ or .' } })} />
        </Field>
        <Field label="Email">
          <input type="email" className={inputCls} {...register('email', { required: true })} />
        </Field>
        <Field label="Phone">
          <input type="tel" className={inputCls} {...register('phone', { required: true })} />
        </Field>
        <p className="text-xs text-ink-2">Member since {new Date(user.createdAt).toLocaleDateString()}</p>
        <Button type="submit" loading={formState.isSubmitting} className="w-full">
          Save profile
        </Button>
      </form>
    </div>
  );
}

const VIS = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'contacts', label: 'My contacts' },
  { value: 'nobody', label: 'Nobody' },
];

function Choice({ title, value, options, onChange }) {
  return (
    <div className="border-b border-line px-6 py-4">
      <div className="mb-2 text-[15px]">{title}</div>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o.value} onClick={() => onChange(o.value)} className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm ${value === o.value ? 'border-brand bg-brand/10 text-brand-dark dark:text-accent' : 'border-line text-ink-2 hover:bg-hover'}`}>
            {value === o.value && <Check size={14} />}
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function BlockedContacts() {
  const { setUser } = useAuth();
  const ui = useUI();
  const [list, setList] = useState(null);
  useEffect(() => {
    userApi
      .blocked()
      .then((r) => setList(r.users))
      .catch(() => setList([]));
  }, []);
  const unblock = async (u) => {
    try {
      const r = await userApi.unblock(u.id);
      setUser(r.user);
      setList((l) => l.filter((x) => x.id !== u.id));
      ui.success(`${u.name} unblocked`);
    } catch (err) {
      ui.error(err.message);
    }
  };
  return (
    <div className="border-b border-line px-6 py-4">
      <div className="mb-2 text-[15px]">Blocked contacts</div>
      {list === null ? (
        <p className="text-sm text-ink-2">Loading…</p>
      ) : list.length === 0 ? (
        <p className="text-sm text-ink-2">You haven't blocked anyone.</p>
      ) : (
        <div>
          {list.map((u) => (
            <div key={u.id} className="flex items-center gap-3 py-2">
              <Avatar user={u} size={36} />
              <span className="min-w-0 flex-1 truncate text-sm">{u.name}</span>
              <Button variant="secondary" onClick={() => unblock(u)}>
                Unblock
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function PrivacySettings() {
  const { user } = useAuth();
  const save = useSave();
  const p = user.privacy || {};
  const set = (patch) => save(() => userApi.privacy(patch));
  return (
    <div>
      <p className="px-6 py-4 text-sm text-ink-2">"My contacts" are people you have a one-to-one chat with.</p>
      <Choice title="Last seen" value={p.lastSeen} options={VIS} onChange={(v) => set({ lastSeen: v })} />
      <Choice title="Online status" value={p.online} options={VIS} onChange={(v) => set({ online: v })} />
      <Choice title="Profile photo" value={p.profilePhoto} options={VIS} onChange={(v) => set({ profilePhoto: v })} />
      <Choice title="About" value={p.about} options={VIS} onChange={(v) => set({ about: v })} />
      <Choice
        title="Status (default audience)"
        value={p.status}
        options={[
          { value: 'contacts', label: 'My contacts' },
          { value: 'everyone', label: 'Everyone I chat with' },
        ]}
        onChange={(v) => set({ status: v })}
      />
      <Toggle label="Read receipts" description="If turned off, you won't send or receive read receipts (blue ticks) in one-to-one chats. Read receipts are always sent in groups." checked={p.readReceipts !== false} onChange={(v) => set({ readReceipts: v })} />
      <BlockedContacts />
    </div>
  );
}

function NotificationSettings() {
  const { user } = useAuth();
  const save = useSave();
  const { requestBrowserPermission } = useNotifications();
  const s = user.notificationSettings || {};
  const set = (patch) => save(() => userApi.notificationSettings(patch));
  const perm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
  return (
    <div>
      <Toggle label="Message notifications" description="Show notifications for new private messages" checked={s.messages !== false} onChange={(v) => set({ messages: v })} />
      <Toggle label="Group notifications" description="Show notifications for group messages" checked={s.groups !== false} onChange={(v) => set({ groups: v })} />
      <Toggle label="Call notifications" description="Missed call notifications" checked={s.calls !== false} onChange={(v) => set({ calls: v })} />
      <Toggle label="Sounds" description="Play a sound for incoming messages" checked={s.sound !== false} onChange={(v) => set({ sound: v })} />
      <Toggle label="Show previews" description="Show message text inside notifications" checked={s.showPreview !== false} onChange={(v) => set({ showPreview: v })} />
      <Toggle label="Desktop notifications" description="Show system notifications when Chatly is in the background" checked={s.browser !== false} onChange={(v) => set({ browser: v })} />
      <div className="px-6 py-4 text-sm text-ink-2">
        Browser permission: <b>{perm}</b>
        {perm === 'default' && (
          <Button variant="secondary" className="ml-3" onClick={requestBrowserPermission}>
            Allow
          </Button>
        )}
        {perm === 'denied' && <p className="mt-1">Notifications are blocked. Enable them in your browser's site settings.</p>}
      </div>
    </div>
  );
}

function ChatSettings() {
  const { theme, setTheme, wallpaper, fontSize, enterToSend, savePreference } = useTheme();
  return (
    <div>
      <div className="px-6 py-4">
        <div className="mb-3 text-[15px]">Theme</div>
        <div className="grid grid-cols-3 gap-2">
          {[
            { v: 'light', label: 'Light', icon: Sun },
            { v: 'dark', label: 'Dark', icon: Moon },
            { v: 'system', label: 'System', icon: Monitor },
          ].map((t) => (
            <button key={t.v} onClick={() => setTheme(t.v)} className={`flex flex-col items-center gap-1.5 rounded-xl border py-3 text-sm ${theme === t.v ? 'border-brand bg-brand/10' : 'border-line hover:bg-hover'}`}>
              <t.icon size={20} /> {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="px-6 py-4">
        <div className="mb-3 text-[15px]">Chat wallpaper</div>
        <div className="grid grid-cols-4 gap-2">
          {WALLPAPERS.map((w) => (
            <button key={w.id} onClick={() => savePreference({ wallpaper: w.id })} title={w.label} className={`wallpaper-${w.id} relative h-16 rounded-lg border-2 ${wallpaper === w.id ? 'border-brand' : 'border-line'}`}>
              {wallpaper === w.id && <Check size={18} className="absolute top-1 right-1 text-brand" />}
              <span className="absolute inset-x-0 bottom-1 text-center text-[11px] text-ink-2">{w.label}</span>
            </button>
          ))}
        </div>
      </div>
      <Choice
        title="Font size"
        value={fontSize}
        options={[
          { value: 'small', label: 'Small' },
          { value: 'medium', label: 'Medium' },
          { value: 'large', label: 'Large' },
        ]}
        onChange={(v) => savePreference({ fontSize: v })}
      />
      <Toggle label="Enter is send" description="Enter key sends your message (Shift+Enter for a new line). On phones Enter always adds a new line." checked={enterToSend} onChange={(v) => savePreference({ enterToSend: v })} />
    </div>
  );
}

function SecuritySettings() {
  const ui = useUI();
  const { logout } = useAuth();
  const { register, handleSubmit, reset, watch, formState } = useForm({ defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' } });
  const onSubmit = async (values) => {
    try {
      await authApi.changePassword(values);
      reset();
      ui.success('Password changed. Other devices were logged out.');
    } catch (err) {
      ui.error(err.message);
    }
  };
  return (
    <div className="space-y-8 p-6">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <h3 className="font-medium">Change password</h3>
        <Field label="Current password">
          <input type="password" autoComplete="current-password" className={inputCls} {...register('currentPassword', { required: true })} />
        </Field>
        <Field label="New password" error={formState.errors.newPassword?.message}>
          <input
            type="password"
            autoComplete="new-password"
            className={inputCls}
            {...register('newPassword', { required: true, minLength: { value: 8, message: 'At least 8 characters' }, validate: (v) => (/[A-Za-z]/.test(v) && /\d/.test(v)) || 'Use letters and numbers' })}
          />
        </Field>
        <Field label="Confirm new password" error={formState.errors.confirmPassword?.message}>
          <input type="password" autoComplete="new-password" className={inputCls} {...register('confirmPassword', { validate: (v) => v === watch('newPassword') || 'Passwords do not match' })} />
        </Field>
        <Button type="submit" loading={formState.isSubmitting}>
          Update password
        </Button>
      </form>
      <div className="space-y-2 border-t border-line pt-6">
        <h3 className="font-medium">Sessions</h3>
        <p className="text-sm text-ink-2">Log out of Chatly on every phone, tablet and computer, including this one.</p>
        <Button
          variant="danger"
          onClick={async () => (await ui.confirm({ title: 'Log out from all devices?', confirmLabel: 'Log out everywhere', danger: true })) && logout(true)}
        >
          <LogOut size={16} /> Log out from all devices
        </Button>
      </div>
    </div>
  );
}

function About() {
  return (
    <div className="space-y-3 p-6 text-sm leading-relaxed text-ink-2">
      <p>
        <b className="text-ink">Chatly</b> is a WhatsApp-inspired messaging app built with React, Node.js, Express, MongoDB, Socket.IO and WebRTC as a semester project.
      </p>
      <p>Messages travel over HTTPS/WSS in production and are stored on the server. Calls are peer-to-peer (DTLS-SRTP encrypted by WebRTC). Chatly does not implement end-to-end encryption of messages.</p>
    </div>
  );
}

const PAGES = {
  profile: { title: 'Profile', el: ProfileSettings },
  privacy: { title: 'Privacy', el: PrivacySettings },
  notifications: { title: 'Notifications', el: NotificationSettings },
  chats: { title: 'Chats', el: ChatSettings },
  security: { title: 'Account security', el: SecuritySettings },
  about: { title: 'About', el: About },
};

export default function SettingsSection({ initial, onBack }) {
  const [page, setPage] = useState(initial);
  const { user, logout } = useAuth();
  const ui = useUI();

  if (page && PAGES[page]) {
    const P = PAGES[page].el;
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <SectionHeader title={PAGES[page].title} onBack={() => (initial === page ? onBack() : setPage(null))} />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <P />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <SectionHeader title="Settings" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <button onClick={() => setPage('profile')} className="flex w-full items-center gap-4 px-5 py-4 text-left hover:bg-hover">
          <Avatar user={user} size={64} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-lg">{user.name}</div>
            <div className="truncate text-sm text-ink-2">{user.about}</div>
          </div>
        </button>
        <div className="mt-2">
          <Row icon={User} title="Profile" subtitle="Name, photo, about, username" onClick={() => setPage('profile')} />
          <Row icon={Lock} title="Privacy" subtitle="Last seen, profile photo, read receipts" onClick={() => setPage('privacy')} />
          <Row icon={Bell} title="Notifications" subtitle="Messages, groups, calls, sounds" onClick={() => setPage('notifications')} />
          <Row icon={Palette} title="Chats" subtitle="Theme, wallpaper, font size" onClick={() => setPage('chats')} />
          <Row icon={KeyRound} title="Account security" subtitle="Change password, log out everywhere" onClick={() => setPage('security')} />
          <Row icon={Info} title="About" subtitle="Chatly v1.0" onClick={() => setPage('about')} />
          <Row
            icon={LogOut}
            title="Log out"
            danger
            onClick={async () => (await ui.confirm({ title: 'Log out?', confirmLabel: 'Log out', danger: true })) && logout()}
          />
        </div>
        <p className="flex items-center justify-center gap-1.5 py-6 text-xs text-ink-2">
          <Shield size={12} /> Signed in as {user.email}
        </p>
      </div>
    </div>
  );
}
