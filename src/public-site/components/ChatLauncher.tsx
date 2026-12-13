// The floating chat button (brief 12). Shown only when the Owner has turned
// the chat on. The chat window itself is a separate file, fetched the first
// time someone opens it (or hovers the button), so pages don't pay for it.
import { lazy, Suspense, useState } from "react";
import { MessageSquareText } from "lucide-react";
import { settings } from "../site";

const loadPanel = () => import("./ChatPanel");
const ChatPanel = lazy(loadPanel);

export function ChatLauncher() {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  if (!settings.chat.enabled) return null;
  return (
    <>
      <button
        type="button"
        className="btn btn-ink chat-fab"
        aria-label="Chat"
        aria-haspopup="dialog"
        aria-expanded={open}
        onPointerEnter={() => void loadPanel()}
        onFocus={() => void loadPanel()}
        onClick={() => {
          setMounted(true);
          setOpen(true);
        }}
        hidden={open}
      >
        <MessageSquareText className="size-5" strokeWidth={1.75} aria-hidden />
        <span className="chat-fab-label">Chat</span>
      </button>
      {mounted && (
        <Suspense fallback={null}>
          <ChatPanel open={open} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
