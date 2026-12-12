"use client";

import { Button, Icon } from "@siapsuruh/ui";
import { useActionState, useState } from "react";
import { type AdminDisputeActionState, resolveDisputeAction } from "@/app/actions";

const initialState: AdminDisputeActionState = { error: false, message: null };
type Resolution = "release" | "refund" | "split" | "";

const resolutionLabels: Record<Exclude<Resolution, "">, string> = {
  release: "Lepas escrow ke pengerja",
  refund: "Kembalikan escrow ke peminta",
  split: "Bagi escrow",
};

export function AdminDisputeForm({ disputeId }: { disputeId: string }) {
  const [state, formAction, pending] = useActionState(resolveDisputeAction, initialState);
  const [resolution, setResolution] = useState<Resolution>("");
  const [solverSharePct, setSolverSharePct] = useState("50");
  const [confirming, setConfirming] = useState(false);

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
      <input type="hidden" name="disputeId" value={disputeId} />
      <label className="field">
        <span className="label">Keputusan penyelesaian</span>
        <select
          className="input"
          name="resolution"
          value={resolution}
          required
          disabled={pending}
          onChange={(event) => {
            setResolution(event.target.value as Resolution);
            setConfirming(false);
          }}
        >
          <option value="" disabled>
            Pilih keputusan
          </option>
          <option value="release">Lepas escrow ke pengerja</option>
          <option value="refund">Kembalikan escrow ke peminta</option>
          <option value="split">Bagi escrow</option>
        </select>
      </label>

      {resolution === "split" ? (
        <label className="field">
          <span className="label">Bagian pengerja (%)</span>
          <input
            className="input"
            name="solverSharePct"
            type="number"
            min={0}
            max={100}
            step={1}
            value={solverSharePct}
            required
            disabled={pending}
            onChange={(event) => {
              setSolverSharePct(event.target.value);
              setConfirming(false);
            }}
          />
        </label>
      ) : (
        <input type="hidden" name="solverSharePct" value="" />
      )}

      {confirming ? (
        <fieldset className="card card--subtle card--pad small">
          <legend className="label">Konfirmasi kedua</legend>
          <p>
            Keputusan ini tidak dapat dibatalkan:{" "}
            <strong>{resolution ? resolutionLabels[resolution] : ""}</strong>
            {resolution === "split"
              ? ` — pengerja menerima ${solverSharePct}% dan peminta menerima ${100 - Number(solverSharePct)}%.`
              : "."}
          </p>
          <label className="row gap-8 mt-8">
            <input type="checkbox" name="confirmed" value="yes" required disabled={pending} />
            <span>Saya telah memeriksa keputusan dan memahami dampaknya pada saldo.</span>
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
          variant={confirming ? "dangerSoft" : "primary"}
          disabled={pending}
          className="grow"
        >
          <Icon name={confirming ? "warning" : "gavel"} />
          {pending ? "Memproses..." : confirming ? "Konfirmasi dan proses" : "Tinjau keputusan"}
        </Button>
      </div>
    </form>
  );
}
