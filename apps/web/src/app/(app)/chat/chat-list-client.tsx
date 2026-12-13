"use client";

import { Avatar, Badge, Button, Card, Icon } from "@siapsuruh/ui";
import Link from "next/link";
import { useMemo } from "react";
import { useDemo } from "@/components/demo-provider";
import type { ChatMessage, Job, Offer } from "@/lib/types";

export function ChatListClient() {
  const { state, getJob } = useDemo();

  const items = useMemo(() => {
    const ids = new Set<string>();
    for (const job of state.mine) ids.add(job.id);
    for (const offer of state.offers) ids.add(offer.jobId);
    for (const id of Object.keys(state.chats)) ids.add(id);

    const list: { job: Job; last?: ChatMessage; offer?: Offer }[] = [];
    for (const id of ids) {
      const job = getJob(id);
      if (!job) continue;
      list.push({
        job,
        last: state.chats[id]?.at(-1),
        offer: state.offers.find((entry) => entry.jobId === id),
      });
    }
    return list;
  }, [state.mine, state.offers, state.chats, getJob]);

  return (
    <>
      <div className="topbar">
        <div className="row gap-10">
          <Link className="icon-btn" href="/beranda" aria-label="Kembali">
            <Icon name="arrow-left" />
          </Link>
          <div className="topbar-title" style={{ fontSize: "1.125rem" }}>
            Chat
          </div>
        </div>
      </div>

      {items.length === 0 ? (
        <Card className="empty">
          <div className="empty-icon">
            <Icon name="message" />
          </div>
          <h3>Belum ada chat</h3>
          <p>Chat muncul setelah kamu mengambil tugas atau mengirim tawaran.</p>
          <Button asChild className="mt-12">
            <Link href="/beranda">Cari tugas</Link>
          </Button>
        </Card>
      ) : (
        <Card style={{ overflow: "hidden" }}>
          {items.map(({ job, last, offer }) => (
            <Link key={job.id} href={`/tugas/${job.id}/chat`} className="notif-item">
              <Avatar size="sm" variant={job.role === "solver" ? "teal" : "gold"}>
                {job.poster.initials}
              </Avatar>
              <div className="grow">
                <div className="row--between">
                  <div className="notif-title">{job.title}</div>
                  {offer ? (
                    <Badge variant={offer.status === "pending" ? "warning" : "outline"}>
                      {offer.status === "pending"
                        ? "Tawaran"
                        : offer.status === "accepted"
                          ? "Disepakati"
                          : "Ditolak"}
                    </Badge>
                  ) : null}
                </div>
                <div className="notif-body">
                  {last?.text ?? "Belum ada pesan. Mulai percakapan."}
                </div>
                <div className="notif-time">
                  {job.status === "completed" ? "Selesai" : job.postedAt}
                </div>
              </div>
            </Link>
          ))}
        </Card>
      )}
    </>
  );
}
