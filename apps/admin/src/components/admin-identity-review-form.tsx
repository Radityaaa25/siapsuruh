"use client";

import { Button, Icon } from "@siapsuruh/ui";
import { useActionState } from "react";
import { type AdminUserActionState, reviewUserIdentityAction } from "@/app/actions";

const initialState: AdminUserActionState = { error: false, message: null };

export function AdminIdentityReviewForm({
  sessionId,
  userId,
  search,
}: {
  sessionId: string;
  userId: string;
  search: string;
}) {
  const [state, formAction, pending] = useActionState(reviewUserIdentityAction, initialState);

  return (
    <form action={formAction} className="col gap-10 mt-12">
      <input type="hidden" name="sessionId" value={sessionId} />
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="q" value={search} />
      <label className="field">
        <span className="label">Catatan moderator</span>
        <textarea
          className="input"
          name="note"
          rows={2}
          maxLength={500}
          disabled={pending}
          placeholder="Wajib diisi jika verifikasi ditolak."
        />
      </label>
      {state.message ? (
        <p className="small" role={state.error ? "alert" : "status"}>
          {state.message}
        </p>
      ) : null}
      <div className="row gap-8">
        <Button type="submit" name="decision" value="approve" disabled={pending} className="grow">
          <Icon name="check" />
          Setujui identitas
        </Button>
        <Button
          type="submit"
          name="decision"
          value="reject"
          variant="dangerSoft"
          disabled={pending}
          className="grow"
        >
          <Icon name="x" />
          Tolak
        </Button>
      </div>
    </form>
  );
}
