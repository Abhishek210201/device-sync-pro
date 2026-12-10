import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Wifi, WifiOff, LoaderCircle } from "lucide-react";
import { useGroupSocket } from "../hooks/useGroupSocket.js";
import { CreateGroupForm, JoinGroupForm, WaitingForApproval, errorText } from "../components/share/GroupForms.jsx";
import GroupPanel from "../components/share/GroupPanel.jsx";
import ChatPanel from "../components/share/ChatPanel.jsx";
import { Alert, Badge, PageHeader } from "../components/ui.jsx";

const CONNECTION_LABEL = {
  connecting: { text: "Connecting", tone: "neutral", Icon: LoaderCircle },
  connected: { text: "Live", tone: "success", Icon: Wifi },
  disconnected: { text: "Offline", tone: "warning", Icon: WifiOff },
  error: { text: "Connection problem", tone: "warning", Icon: WifiOff },
};

export default function Share() {
  const [params, setParams] = useSearchParams();
  const hub = useGroupSocket();
  const [error, setError] = useState("");
  const { connection, group, notice, setNotice, waiting } = hub;
  const online = connection === "connected";
  const StatusInfo = CONNECTION_LABEL[connection] || CONNECTION_LABEL.connecting;

  // Invite links open this page with ?join=CODE. Clear it once read so a refresh does not re-trigger.
  const joinCode = params.get("join") || "";
  useEffect(() => {
    if (joinCode) setParams({}, { replace: true });
  }, [joinCode, setParams]);

  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice, setNotice]);

  if (!group && waiting) {
    return (
      <>
        <PageHeader title="Share" />
        <div className="mx-auto max-w-md">
          <WaitingForApproval code={waiting.code} onCancel={hub.leaveGroup} />
        </div>
      </>
    );
  }

  if (!group) {
    return (
      <>
        <PageHeader
          title="Share"
          description="Create a private group, or join one with a code. Send files, links and messages to everyone or one person."
          actions={<Badge tone={StatusInfo.tone}><StatusInfo.Icon className="h-3 w-3" aria-hidden />{StatusInfo.text}</Badge>}
        />
        {notice && <div className="mb-4"><Alert tone={notice.tone}>{notice.text}</Alert></div>}
        {error && <div className="mb-4"><Alert>{error}</Alert></div>}
        <div className="grid gap-6 lg:grid-cols-2">
          <CreateGroupForm disabled={!online} onCreate={hub.createGroup} />
          <JoinGroupForm
            disabled={!online}
            initialCode={joinCode}
            onJoin={hub.joinGroup}
          />
        </div>
        {!online && (
          <p className="mt-4 text-center text-sm text-ink-500">Creating or joining needs a connection. Reconnect and this page will update.</p>
        )}
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={group.name}
        description={`Group code ${group.code} · ${group.members.length} of ${group.maxMembers} devices`}
        actions={<Badge tone={StatusInfo.tone}><StatusInfo.Icon className="h-3 w-3" aria-hidden />{StatusInfo.text}</Badge>}
      />
      {notice && <div className="mb-4"><Alert tone={notice.tone}>{notice.text}</Alert></div>}
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}

      <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
        <GroupPanel
          group={group}
          idleMinutes={hub.idleMinutes}
          isHost={hub.isHost}
          pending={hub.pending}
          myId={hub.myId}
          onApprove={hub.approve}
          onDeny={hub.deny}
          onKick={hub.kick}
          onSetLocked={hub.setLocked}
          onLeave={hub.leaveGroup}
          onDelete={hub.deleteGroup}
        />
        <ChatPanel
          group={group}
          items={hub.items}
          typing={hub.typing}
          connection={connection}
          outboxCount={hub.outboxCount}
          myId={hub.myId}
          onSendText={hub.sendText}
          onSendFile={hub.sendFile}
          onTyping={hub.signalTyping}
          onError={(text) => setError(text || errorText())}
        />
      </div>
    </>
  );
}
