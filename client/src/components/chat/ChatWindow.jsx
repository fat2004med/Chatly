import { useCallback, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useChatActions, useChatState } from '../../context/ChatContext';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useUI } from '../../context/UIContext';
import { userApi } from '../../services/api';
import ChatHeader from './ChatHeader';
import MessageList from './MessageList';
import Composer from './Composer';
import ChatSearch from './ChatSearch';
import ForwardModal from './ForwardModal';
import MessageInfoModal from './MessageInfoModal';
import MediaViewer from './MediaViewer';

export default function ChatWindow({ conversation }) {
  const { user, setUser } = useAuth();
  const { wallpaper, fontSize } = useTheme();
  const { messages, typing } = useChatState();
  const chat = useChatActions();
  const ui = useUI();
  const [replyTo, setReplyTo] = useState(null);
  const [editing, setEditing] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [forwarding, setForwarding] = useState(null);
  const [infoFor, setInfoFor] = useState(null);
  const [viewer, setViewer] = useState(null);

  const page = messages[conversation.id];
  const isMember = conversation.participants.some((p) => p.id === user.id);
  const isAdmin = conversation.admins?.includes(user.id);
  const readOnly = conversation.type === 'group' && conversation.settings?.onlyAdminsCanSend && !isAdmin;
  const other = conversation.type === 'private' ? conversation.participants.find((p) => p.id !== user.id) : null;
  const blocked = Boolean(other && user.blockedIds?.includes(other.id));

  const unblock = async () => {
    try {
      const r = await userApi.unblock(other.id);
      setUser(r.user);
      ui.success('Contact unblocked');
    } catch (err) {
      ui.error(err.message);
    }
  };

  const onMessageAction = useCallback(
    async (action, msg, extra) => {
      try {
        switch (action) {
          case 'reply':
            setEditing(null);
            setReplyTo(msg);
            break;
          case 'edit':
            setReplyTo(null);
            setEditing(msg);
            break;
          case 'copy':
            await navigator.clipboard.writeText(msg.text);
            ui.toast('Copied to clipboard');
            break;
          case 'star':
            await chat.toggleStar(msg);
            break;
          case 'react':
            await chat.react(msg, extra);
            break;
          case 'forward':
            setForwarding(msg);
            break;
          case 'info':
            setInfoFor(msg);
            break;
          case 'jump':
            await chat.jumpTo(conversation.id, msg.id);
            break;
          case 'view':
            setViewer(msg);
            break;
          case 'retry':
            chat.discardFailed(conversation.id, msg.id);
            if (msg.type === 'text') await chat.sendText(conversation.id, msg.text, msg.replyTo);
            else ui.error('Please attach the file again');
            break;
          case 'discard':
            chat.discardFailed(conversation.id, msg.id);
            break;
          case 'delete': {
            const mine = msg.senderId === user.id;
            const canEveryone = mine && !msg.deleted && Date.now() - new Date(msg.createdAt) < 2 * 864e5 && msg.type !== 'call';
            const scope = await ui.confirm({
              title: 'Delete message?',
              options: [canEveryone && { label: 'Delete for everyone', value: 'everyone', danger: true }, { label: 'Delete for me', value: 'me', danger: !canEveryone }].filter(Boolean),
            });
            if (scope) await chat.deleteMessage(msg, scope);
            break;
          }
          default:
        }
      } catch (err) {
        ui.error(err.message);
      }
    },
    [chat, ui, user.id, conversation.id]
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ChatHeader conversation={conversation} typing={typing[conversation.id]} onSearch={() => setSearchOpen((s) => !s)} />
      {searchOpen && <ChatSearch conversation={conversation} onClose={() => setSearchOpen(false)} />}
      <div className={`relative flex min-h-0 flex-1 flex-col wallpaper-${wallpaper} font-size-${fontSize}`}>
        <MessageList conversation={conversation} page={page} meId={user.id} onAction={onMessageAction} />
      </div>
      {!isMember ? (
        <div className="bg-panel-2 px-6 py-4 text-center text-sm text-ink-2">You can't send messages to this group because you're no longer a member.</div>
      ) : blocked ? (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 bg-panel-2 px-6 py-4 text-center text-sm text-ink-2">
          <span>You blocked this contact. Unblock to send messages.</span>
          <button onClick={unblock} className="rounded-full bg-brand px-4 py-1.5 text-sm font-medium text-white">
            Unblock
          </button>
        </div>
      ) : readOnly ? (
        <div className="flex items-center justify-center gap-2 bg-panel-2 px-6 py-4 text-center text-sm text-ink-2">
          <ShieldAlert size={16} /> Only admins can send messages
        </div>
      ) : (
        <Composer key={conversation.id} conversation={conversation} replyTo={replyTo} onCancelReply={() => setReplyTo(null)} editing={editing} onCancelEdit={() => setEditing(null)} />
      )}
      {forwarding && <ForwardModal message={forwarding} onClose={() => setForwarding(null)} />}
      {infoFor && <MessageInfoModal message={infoFor} conversation={conversation} onClose={() => setInfoFor(null)} />}
      {viewer && <MediaViewer message={viewer} conversation={conversation} onClose={() => setViewer(null)} />}
    </div>
  );
}
