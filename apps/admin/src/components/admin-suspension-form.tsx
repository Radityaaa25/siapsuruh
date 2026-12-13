"use client";

import { Button, Icon } from "@siapsuruh/ui";
import { useActionState, useState } from "react";
import { type AdminUserActionState, setUserSuspensionAction } from "@/app/actions";

const initialState: AdminUserActionState = { error: false, message: null };
type Decision = "suspend" | "unsuspend";

export function AdminSuspensionForm({
  userId,
  search,
  isSuspended,
}: {
  userId: string;
  search: string;
  isSuspended: boolean;
}) {
  const [state, formAction, pending] = useActionState(setUserSuspensionAction, initialState);
  const [decision, setDecision] = useState<Decision>("suspend");
  const [untilLocal, setUntilLocal] = useState("");
  const [confirming, setConfirming] = useState(false);

  const untilDate = untilLocal ? new Date(untilLocal) : null;
  const untilIso =
    decision === "suspend" && untilDate && !Number.isNaN(untilDate.getTime())
      ? untilDate.toISOString()
      : "";

  return (
    <form
      action={formAction}
      className="col gap-10 mt-16"
      onSubmit={(event) => {
        if (!confirming) {
          event.preventDefault();
          setConfirming(true);
        }
      }}
    >
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="q" value={search} />
      <input type="hidden" name="until" value={untilIso} />
      <label className="field">
        <span className="label">Tindakan suspensi</span>
        <select
          className="input"
          name="decision"
          value={decision}
          disabled={pending}
          onChange={(event) => {
            setDecision(event.target.value as Decision);
            setConfirming(false);
          }}
        >
          <option value="suspend">Terapkan atau perpanjang suspensi</option>
          {isSuspended ? <option value="unsuspend">Cabut suspensi</option> : null}
        </select>
      </label>
      {decision === "suspend" ? (
        <label className="field">
          <span className="label">Suspensi berlaku sampai</span>
          <input
            className="input"
            type="datetime-local"
            value={untilLocal}
            required
            disabled={pending}
            onChange={(event) => {
              setUntilLocal(event.target.value);
              setConfirming(false);
            }}
          />
        </label>
      ) : null}
      <label className="field">
        <span className="label">Alasan / catatan tindakan</span>
        <textarea
          className="input"
          name="reason"
          rows={3}
          minLength={5}
          maxLength={500}
          required
          disabled={pending}
          placeholder="Catatan wajib disimpan pada audit admin."
          onChange={() => setConfirming(false)}
        />
      </label>
      {confirming ? (
        <fieldset className="card card--subtle card--pad small">
          <legend className="label">Konfirmasi tindakan akun</legend>
          <p>
            {decision === "suspend"
              ? `Pengguna tidak dapat mengambil tugas sampai ${untilLocal || "waktu yang dipilih"}.`
              : "Suspensi pengguna akan dicabut."}
          </p>
          <label className="row gap-8 mt-8">
            <input type="checkbox" name="confirmed" value="yes" required disabled={pending} />
            <span>Saya telah memeriksa alasan dan dampak tindakan ini.</span>
          </label>
        </fieldset>
      ) : null}
      {state.message ? (
        <p className="small" role={state.error ? "alert" : "status"}>
          {state.message}
        </p>
      ) : null}
      <div className="row gap-8">
        {confirming ? (
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            className="grow"
            onClick={() => setConfirming(false)}
          >
            Kembali
          </Button>
        ) : null}
        <Button
          type="submit"
          variant={confirming ? "dangerSoft" : "secondary"}
          disabled={pending}
          className="grow"
        >
          <Icon name={confirming ? "warning" : "shield"} />
          {pending ? "Memproses..." : confirming ? "Konfirmasi tindakan" : "Tinjau tindakan"}
        </Button>
      </div>
    </form>
  );
}
