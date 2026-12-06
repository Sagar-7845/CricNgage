import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MAX_LENGTH, REACTIONS, REACTION_NAMES } from '../../rooms/chat.js';
import { teamSlug } from '../../match/preferences.js';
import { TopThree } from './LeaderboardTab.jsx';
import { FanAvatar } from '../avatars/FanAvatar.jsx';
import { Empty } from '../ui/Empty.jsx';
import { IconChat } from '../icons.jsx';

const NEAR_BOTTOM_PX = 48;

function Message({ m, me }) {
  if (m.kind === 'system') {
    return (
      <li className={`msg msg--system msg--${m.tone ?? 'info'}`}>
        <span className="msg__text">{m.text}</span>
        {m.label && <span className="msg__when">{m.label}</span>}
      </li>
    );
  }
  return (
    <li className={`msg msg--${m.kind}${m.pid === me ? ' is-mine' : ''}`} data-team={teamSlug(m.team ?? '')}>
      <FanAvatar team={m.team} name={m.nickname} size={32} />
      <span className="msg__bubble">
        <span className="msg__head">
          <span className="msg__name">{m.nickname}</span>
          {m.label && <span className="msg__when" aria-label={`over ${m.label}`}>{m.label}</span>}
        </span>
        <span className={m.kind === 'reaction' ? 'msg__reaction' : 'msg__text'}>{m.text}</span>
      </span>
    </li>
  );
}

/** Room chat: latest 100 messages, auto-scroll unless you scrolled up, a "new messages" pill. */
export function ChatTab({ room, onRead, embedded = false }) {
  const { messages, standings, me, send } = room;
  const listRef = useRef(null);
  const atBottom = useRef(true);
  const lastCount = useRef(0);
  const [newCount, setNewCount] = useState(0);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');

  const toBottom = () => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
    atBottom.current = true;
    setNewCount(0);
  };

  // New messages: follow them if you are at the bottom, otherwise count them in the pill.
  useLayoutEffect(() => {
    const added = messages.length - lastCount.current;
    lastCount.current = messages.length;
    if (added <= 0 && lastCount.current !== 0) return;
    if (atBottom.current) toBottom();
    else if (added > 0) setNewCount((n) => n + added);
  }, [messages]);

  // Being on this tab reads everything.
  const latest = messages.at(-1)?.ts ?? 0;
  useEffect(() => {
    onRead(latest);
  }, [latest, onRead]);

  function onScroll() {
    const el = listRef.current;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    if (atBottom.current) setNewCount(0);
  }

  function submit(e) {
    e.preventDefault();
    const r = send(text);
    if (r.ok) {
      setText('');
      setNote('');
      atBottom.current = true;
    } else if (r.reason === 'slow') setNote('One message a second. Try again.');
    else if (r.reason === 'too-long') setNote(`Keep it under ${MAX_LENGTH} characters.`);
  }

  function react(emoji) {
    const r = send(emoji, { reaction: true });
    setNote(r.ok ? '' : 'One message a second. Try again.');
    if (r.ok) atBottom.current = true;
  }

  const Root = embedded ? 'section' : 'main';
  return (
    <Root className={embedded ? 'chat chat--embedded' : 'screen tabscreen chat'} aria-label={embedded ? 'Room chat panel' : undefined}>
      {!embedded && <TopThree ranking={standings.ranking} me={me} />}
      <div className="chat__wrap">
        <ol className="chat__list" ref={listRef} onScroll={onScroll} role="log" aria-label="Room chat">
          {messages.length === 0 && <li className="chat__empty"><Empty icon={IconChat}>Quiet in here. Say hi or send a reaction.</Empty></li>}
          {messages.map((m) => <Message key={m.key} m={m} me={me} />)}
        </ol>
        {newCount > 0 && (
          <button type="button" className="chat__pill" onClick={toBottom}>
            {newCount} new message{newCount === 1 ? '' : 's'}
          </button>
        )}
      </div>
      <div className="chat__dock">
      <div className="reactions" role="group" aria-label="Quick reactions">
        {REACTIONS.map((e, i) => (
          <button key={e} type="button" className="reactions__btn" aria-label={REACTION_NAMES[i]} onClick={() => react(e)}>
            <span aria-hidden="true">{e}</span>
          </button>
        ))}
      </div>
      <form className="composer" onSubmit={submit}>
        <label className="sr-only" htmlFor="chat-input">Message</label>
        <input
          id="chat-input"
          className="field"
          value={text}
          maxLength={MAX_LENGTH}
          autoComplete="off"
          placeholder="Message the room"
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="btn btn--primary" disabled={text.trim() === ''}>Send</button>
        {(note || text.length > MAX_LENGTH - 50) && (
          <p className="composer__note" role="status">{note || `${MAX_LENGTH - text.length} left`}</p>
        )}
      </form>
      </div>
    </Root>
  );
}
