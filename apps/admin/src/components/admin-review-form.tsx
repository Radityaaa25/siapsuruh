"use client";

import { Button, Icon } from "@siapsuruh/ui";
import { useActionState } from "react";
import { type AdminReviewActionState, reviewJobAction } from "@/app/actions";

const initialState: AdminReviewActionState = { error: false, message: null };

export function AdminReviewForm({ jobId }: { jobId: string }) {
  const [state, formAction, pending] = useActionState(reviewJobAction, initialState);

  return (
    <form action={formAction} className="col gap-10 mt-16">
      <input type="hidden" name="jobId" value={jobId} />
      <label className="field">
        <span className="label">Alasan penolakan</span>
        <textarea
          className="input"
          name="reason"
          rows={3}
          maxLength={500}
          placeholder="Wajib diisi jika tugas ditolak."
          disabled={pending}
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
          {pending ? "Memproses..." : "Setujui"}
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
