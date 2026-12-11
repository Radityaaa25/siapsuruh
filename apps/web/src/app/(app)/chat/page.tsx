import type { Metadata } from "next";
import { ChatListClient } from "./chat-list-client";

export const metadata: Metadata = { title: "Chat" };

export default function ChatListPage() {
  return <ChatListClient />;
}
