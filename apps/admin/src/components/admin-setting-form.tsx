"use client";

import { Button, Icon } from "@siapsuruh/ui";
import { useActionState, useState } from "react";
import { type AdminSettingActionState, setAdminSettingAction } from "@/app/actions";

const initialState: AdminSettingActionState = { error: false, message: null };

export function AdminSettingForm({
  settingKey,
  currentValue,
  label,
}: {
  settingKey: "kill_claims" | "kill_withdraw" | "kill_ai";
  currentValue: boolean;
  label: string;
}) {
  const [state, formAction, pending] = useActionState(setAdminSettingAction, initialState);
  const [value, setValue] = useState(currentValue);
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
      <input type="hidden" name="key" value={settingKey} />
      <label className="field">
        <span className="label">Status {label.toLowerCase()}</span>
        <select
          className="input"
          name="value"
          value={value ? "true" : "false"}
          disabled={pending}
          onChange={(event) => {
            setValue(event.target.value === "true");
            setConfirming(false);
          }}
        >
          <option value="false">Nonaktif — layanan berjalan normal</option>
          <option value="true">Aktif — layanan dijeda/dinonaktifkan</option>
        </select>
      </label>
      {confirming ? (
        <fieldset className="card card--subtle card--pad small">
          <legend className="label">Konfirmasi pengaturan darurat</legend>
          <p>
            {value
              ? `Mengaktifkan ${label.toLowerCase()} akan memengaruhi pengguna aplikasi.`
              : `Menonaktifkan ${label.toLowerCase()} akan memulihkan layanan.`}
          </p>
          <label className="row gap-8 mt-8">
            <input type="checkbox" name="confirmed" value="yes" required disabled={pending} />
            <span>Saya memahami dampak perubahan ini.</span>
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
          variant={confirming && value ? "dangerSoft" : "secondary"}
          disabled={pending || value === currentValue}
          className="grow"
        >
          <Icon name={confirming ? "warning" : "power"} />
          {pending ? "Menyimpan..." : confirming ? "Konfirmasi perubahan" : "Tinjau perubahan"}
        </Button>
      </div>
    </form>
  );
}
