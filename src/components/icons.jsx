// Icons from lucide-react, under the names the app uses. Decorative: buttons carry their own labels.
import { ArrowDown, ArrowUp, Calendar, Check, ChevronRight, CircleHelp, Clapperboard, Flag, Home, Info, LayoutList, LogIn, LogOut, MessageCircle, Monitor, Pause, Play, RotateCcw, Settings, ShieldCheck, Swords, Ticket, Users, Volume2, VolumeX, X } from 'lucide-react';

const wrap = (Icon) => function Wrapped({ size = 24 }) {
  return <Icon size={size} strokeWidth={1.9} aria-hidden="true" focusable="false" />;
};

export const IconHome = wrap(Home);
export const IconMatch = wrap(Monitor);
export const IconPlay = wrap(Swords);
export const IconCalls = wrap(Check);
export const IconRoom = wrap(Users);
export const IconTicket = wrap(Ticket);
export const IconSettings = wrap(Settings);
export const IconInfo = wrap(Info);
export const IconTour = wrap(Flag);
export const IconRestart = wrap(RotateCcw);
export const IconExit = wrap(LogOut);
export const IconSignIn = wrap(LogIn);
export const IconSave = wrap(ShieldCheck);
export const IconTimeline = wrap(LayoutList);
export const IconChevron = wrap(ChevronRight);
export const IconChat = wrap(MessageCircle);
export const IconSound = wrap(Volume2);
export const IconMute = wrap(VolumeX);
export const IconClose = wrap(X);
export const IconPause = wrap(Pause);
export const IconResume = wrap(Play);
export const IconMoments = wrap(Clapperboard);
export const IconHelp = wrap(CircleHelp);
export const IconFilm = wrap(Clapperboard);
export const IconDate = wrap(Calendar);
export const IconArrowUp = wrap(ArrowUp);
export const IconArrowDown = wrap(ArrowDown);
