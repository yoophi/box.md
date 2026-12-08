import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { AgentChatModel } from "../model/use-agent-chat";
import { readySession } from "../model/chat-fixture";
import { AgentChatSheet } from "./AgentChatSheet";

afterEach(cleanup);
it("creates Codex sessions with a supported model instead of inheriting the global default", () => {
  const chat = model();
  chat.agents[0].models = [
    { id: "gpt-5.6-sol", label: "GPT-5.6 Sol" },
    { id: "gpt-5.6-luna", label: "GPT-5.6 Luna" },
  ];
  chat.agents.push({ id: "claude-code", label: "Claude Code", command: "claude-agent-acp" });
  render(
    <AgentChatSheet model={chat} open workspace="/one" blocked={false} onHide={() => {}} />,
  );
  fireEvent.click(screen.getByRole("button", { name: "새 세션" }));
  expect(chat.createSession).toHaveBeenCalledWith({
    agentId: "codex", permissionMode: "default", modelId: "gpt-5.6-sol",
  });
  fireEvent.change(screen.getByRole("combobox", { name: "채팅 모델" }), {
    target: { value: "gpt-5.6-luna" },
  });
  fireEvent.click(screen.getByRole("button", { name: "새 세션" }));
  expect(chat.createSession).toHaveBeenLastCalledWith({
    agentId: "codex", permissionMode: "default", modelId: "gpt-5.6-luna",
  });
  fireEvent.change(screen.getByRole("combobox", { name: "채팅 에이전트" }), {
    target: { value: "claude-code" },
  });
  fireEvent.click(screen.getByRole("button", { name: "새 세션" }));
  expect(chat.createSession).toHaveBeenLastCalledWith({
    agentId: "claude-code", permissionMode: "default", modelId: undefined,
  });
});
it("attaches the open document to a message until the user removes it", async () => {
  const chat = model();
  const view = (document: { kind: string; id: string; title: string } | null) => (
    <AgentChatSheet model={chat} open workspace="/work" blocked={false} onHide={() => {}} document={document} />
  );
  const { rerender } = render(view({ kind: "document", id: "notes/plan.md", title: "plan.md" }));
  const input = screen.getByRole("textbox", { name: "채팅 메시지" });
  fireEvent.change(input, { target: { value: "요약해줘" } });
  fireEvent.submit(input.closest("form")!);
  await waitFor(() => expect(chat.send).toHaveBeenLastCalledWith("session-one", '@document#notes/plan.md "plan.md"\n\n요약해줘'));
  fireEvent.click(screen.getByRole("button", { name: "문서 첨부 빼기" }));
  fireEvent.change(input, { target: { value: "다시" } });
  fireEvent.submit(input.closest("form")!);
  await waitFor(() => expect(chat.send).toHaveBeenLastCalledWith("session-one", "다시"));
  // another document is attached again
  rerender(view({ kind: "document", id: "b.md", title: "b.md" }));
  expect(screen.getByRole("button", { name: "문서 첨부 빼기" })).toBeTruthy();
});
it("shows the account and plan usage, and offers the folder's earlier conversation once", () => {
  localStorage.setItem("box.md.agent-sessions", JSON.stringify({ "/work": { agent: "codex", session: "acp-1" } }));
  const chat = { ...model(), limits: [{ agentId: "codex", available: true, account: { email: "me@example.com", plan: "pro" }, windows: [{ label: "weekly", usedPercent: 31.6 }] }] } as AgentChatModel;
  const { rerender } = render(<AgentChatSheet model={chat} open workspace="/work" blocked={false} onHide={() => {}} />);
  expect(screen.getByLabelText("계정과 사용량").textContent).toBe("me@example.com · pro · weekly 32% 사용");
  fireEvent.click(screen.getByRole("button", { name: "이전 대화 이어가기" }));
  expect(chat.createSession).toHaveBeenLastCalledWith({
    agentId: "codex", permissionMode: "default", modelId: undefined,
    resumeSessionId: "acp-1", resumePolicy: "resumeIfAvailable",
  });
  // once that conversation is open, the session reports the same ID and the offer goes away
  const resumed = { ...readySession(), events: [{ sequence: 1, event: { type: "lifecycle", status: "sessionCreated", message: "acp-1" } }] };
  rerender(<AgentChatSheet model={{ ...chat, snapshot: { ...chat.snapshot!, sessions: [resumed] } } as AgentChatModel} open workspace="/work" blocked={false} onHide={() => {}} />);
  expect(screen.queryByRole("button", { name: "이전 대화 이어가기" })).toBeNull();
  // ending that session offers it again, so another model can continue the conversation
  rerender(<AgentChatSheet model={{ ...chat, snapshot: { ...chat.snapshot!, sessions: [{ ...resumed, status: "closed" }] } } as AgentChatModel} open workspace="/work" blocked={false} onHide={() => {}} />);
  expect(screen.getByRole("button", { name: "이전 대화 이어가기" })).toBeTruthy();
  localStorage.clear();
});
function model(): AgentChatModel {
  return {
    snapshot: {
      connection: "connected",
      disposed: false,
      sessions: [readySession()],
    },
    agents: [{ id: "codex", label: "Codex", command: "codex-acp" }],
    limits: [],
    busy: false,
    error: null,
    reconnect: vi.fn(async () => null),
    createSession: vi.fn(async () => null),
    send: vi.fn(async () => true),
    respond: vi.fn(async () => null),
    closeSession: vi.fn(async () => null),
  };
}
it("retains a draft across hide/show and hiding never cancels the session", () => {
  const chat = model(),
    hide = vi.fn();
  const view = render(
    <AgentChatSheet
      model={chat}
      open
      workspace="/one"
      blocked={false}
      onHide={hide}
    />,
  );
  fireEvent.change(screen.getByRole("textbox", { name: "채팅 메시지" }), {
    target: { value: "작성 중" },
  });
  fireEvent.click(screen.getByRole("button", { name: "채팅 숨기기" }));
  expect(hide).toHaveBeenCalledOnce();
  expect(chat.closeSession).not.toHaveBeenCalled();
  view.rerender(
    <AgentChatSheet
      model={chat}
      open={false}
      workspace="/one"
      blocked={false}
      onHide={hide}
    />,
  );
  view.rerender(
    <AgentChatSheet
      model={chat}
      open
      workspace="/one"
      blocked={false}
      onHide={hide}
    />,
  );
  expect(
    (
      screen.getByRole("textbox", {
        name: "채팅 메시지",
      }) as HTMLTextAreaElement
    ).value,
  ).toBe("작성 중");
});
it("shows streaming text and sends the exact permission/session identifiers", () => {
  const chat = model();
  chat.snapshot = {
    ...chat.snapshot!,
    sessions: [
      {
        ...readySession("run-permission"),
        status: "busy",
        messages: [{ id: "reply", role: "assistant", text: "실시간 답변 🌱" }],
        permissions: [
          {
            id: "permission-42",
            title: "문서 읽기",
            input: { path: "note.md" },
            options: [
              { optionId: "allow-one", name: "한 번 허용", kind: "allow_once" },
            ],
            responding: false,
          },
        ],
      },
    ],
  };
  render(
    <AgentChatSheet
      model={chat}
      open
      workspace="/one"
      blocked={false}
      onHide={() => {}}
    />,
  );
  expect(screen.getByText("실시간 답변 🌱")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "한 번 허용" }));
  expect(chat.respond).toHaveBeenCalledWith(
    "run-permission",
    "permission-42",
    "allow-one",
  );
  fireEvent.click(screen.getByRole("button", { name: "세션 종료" }));
  expect(chat.closeSession).toHaveBeenCalledWith("run-permission");
});
it("blocks keyboard submission when disconnected and displays an unknown delivery without resending", () => {
  const chat = model();
  chat.snapshot = {
    ...chat.snapshot!,
    connection: "reconnecting",
    sessions: [
      {
        ...readySession(),
        messages: [
          {
            id: "unknown",
            role: "user",
            text: "확인 필요",
            delivery: { kind: "unknown", reason: "lost" },
          },
        ],
      },
    ],
  };
  render(
    <AgentChatSheet
      model={chat}
      open
      workspace="/one"
      blocked={false}
      onHide={() => {}}
    />,
  );
  const input = screen.getByRole("textbox", { name: "채팅 메시지" });
  fireEvent.change(input, { target: { value: "오프라인 새 메시지" } });
  fireEvent.keyDown(input, { key: "Enter", metaKey: true });
  fireEvent.submit(input.closest("form")!);
  expect(chat.send).not.toHaveBeenCalled();
  expect(screen.getByText("전송 결과 확인 필요")).toBeTruthy();
});
