// The AI service key on the AI chat screen. The Owner picks Groq or OpenAI and
// pastes a key; the Worker checks it with the provider before saving it
// encrypted. The browser never gets the key back, only its last 4 characters.
import { useId, useState, type FormEvent } from "react";
import { AI_PROVIDERS, AI_PROVIDER_IDS, type AiProvider } from "../../shared/ai-providers";
import { formatDate } from "../../shared/format";
import { api, ApiError } from "../api";
import { Field, Modal, inputProps } from "../ui";
import { useChatStatus, type KeyStatus } from "./shared";

type Mode = "view" | "key" | "model";

export function AiKeyPanel() {
  const status = useChatStatus();
  const saved = status.key;
  const [mode, setMode] = useState<Mode>(saved ? "view" : "key");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const headingId = useId();

  const run = async (fn: () => Promise<KeyStatus>) => {
    setBusy(true);
    setError("");
    try {
      const next = await fn();
      status.setKeyStatus(next);
      setMode(next.key ? "view" : "key");
      return true;
    } catch (e) {
      setError((e as ApiError).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4 border-y border-rule py-6">
      <h2 id={headingId} className="text-xl leading-none">
        AI service key
      </h2>

      {!status.canStore && !saved && (
        <p role="status" className="border-l-4 border-ink bg-paper-2 px-4 py-3">
          Keys can't be saved on this site yet: its DATA_KEY secret isn't set. Ask your developer.
        </p>
      )}

      {saved && mode === "view" && (
        <>
          <p>
            {AI_PROVIDERS[saved.provider].label} key ending <span className="font-medium tabular-nums">{saved.last4}</span> is saved.
            <br />
            Model: <span className="font-medium">{saved.model}</span>
          </p>
          <p className="text-sm text-muted">
            Changed {formatDate(saved.updated_at)}
            {saved.updated_by ? ` by ${saved.updated_by}` : ""}
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn btn-line btn-sm" onClick={() => setMode("key")}>
              Replace key
            </button>
            <button type="button" className="btn btn-line btn-sm" onClick={() => setMode("model")}>
              Change model
            </button>
            <button type="button" className="btn btn-line btn-sm" onClick={() => setConfirmRemove(true)}>
              Remove key
            </button>
          </div>
        </>
      )}

      {!saved && status.envKey && mode === "key" && (
        <p className="text-sm text-muted">Your developer added a key when the site was set up. Add your own here to use your account instead.</p>
      )}

      {mode === "key" && status.canStore && (
        <KeyForm
          busy={busy}
          initialProvider={saved?.provider ?? "groq"}
          onCancel={saved ? () => setMode("view") : undefined}
          onSave={(body) => run(() => api<KeyStatus>("/ai-key", { method: "PUT", body }))}
        />
      )}

      {mode === "model" && saved && (
        <ModelForm
          busy={busy}
          provider={saved.provider}
          current={saved.model}
          onCancel={() => setMode("view")}
          onSave={(model) => run(() => api<KeyStatus>("/ai-key", { method: "PATCH", body: { model } }))}
        />
      )}

      {error && (
        <p role="alert" className="text-error">
          {error}
        </p>
      )}

      <Modal open={confirmRemove} onClose={() => setConfirmRemove(false)} title="Remove the AI key?">
        <p>
          The chat disappears from the site until a key is added again.
          {status.envKey ? " The key your developer added will be used instead." : ""}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            className="btn btn-ink"
            autoFocus
            onClick={() => {
              setConfirmRemove(false);
              void run(() => api<KeyStatus>("/ai-key", { method: "DELETE" }));
            }}
          >
            Remove key
          </button>
          <button type="button" className="btn btn-line" onClick={() => setConfirmRemove(false)}>
            Keep it
          </button>
        </div>
      </Modal>
    </section>
  );
}

function KeyForm({
  busy, initialProvider, onSave, onCancel,
}: {
  busy: boolean;
  initialProvider: AiProvider;
  onSave: (body: { provider: AiProvider; key: string; model: string }) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const id = useId();
  const [provider, setProvider] = useState<AiProvider>(initialProvider);
  const [key, setKey] = useState("");
  const [model, setModel] = useState("");
  const p = AI_PROVIDERS[provider];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    // The key leaves the form as soon as it's sent, saved or not.
    if (await onSave({ provider, key: key.trim(), model: model.trim() })) setKey("");
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" autoComplete="off">
      <fieldset>
        <legend className="label mb-2">Provider</legend>
        <div className="segments" role="group">
          {AI_PROVIDER_IDS.map((v) => (
            <label key={v}>
              <input type="radio" name={`${id}-provider`} checked={provider === v} onChange={() => setProvider(v)} />
              <span>{AI_PROVIDERS[v].label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field
        id={`${id}-key`}
        label={`${p.label} API key`}
        hint={
          <>
            Create one at{" "}
            <a href={p.keysUrl} target="_blank" rel="noreferrer" className="link">
              {p.keysUrl.replace("https://", "")}
            </a>
            , then paste it here. It's checked with {p.label}, stored encrypted and never shown again.
          </>
        }
      >
        <input
          {...inputProps(`${id}-key`)}
          type="password"
          required
          spellCheck={false}
          autoComplete="off"
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
      </Field>
      <Field id={`${id}-model`} label="Model (optional)" hint={`Leave empty for ${p.model}, a good low-cost choice.`}>
        <input {...inputProps(`${id}-model`)} type="text" spellCheck={false} placeholder={p.model} value={model} onChange={(e) => setModel(e.target.value)} />
      </Field>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn btn-ink" disabled={busy || !key.trim()}>
          {busy ? `Checking with ${p.label}` : "Check and save key"}
        </button>
        {onCancel && (
          <button type="button" className="btn btn-line" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

function ModelForm({
  busy, provider, current, onSave, onCancel,
}: {
  busy: boolean;
  provider: AiProvider;
  current: string;
  onSave: (model: string) => Promise<boolean>;
  onCancel: () => void;
}) {
  const id = useId();
  const [model, setModel] = useState(current);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void onSave(model.trim());
      }}
      className="flex flex-col gap-5"
    >
      <Field id={`${id}-model`} label="Model" hint={`${AI_PROVIDERS[provider].label}'s default is ${AI_PROVIDERS[provider].model}`}>
        <input {...inputProps(`${id}-model`)} type="text" spellCheck={false} required value={model} onChange={(e) => setModel(e.target.value)} />
      </Field>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn btn-ink" disabled={busy || !model.trim()}>
          {busy ? "Checking" : "Save model"}
        </button>
        <button type="button" className="btn btn-line" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
      </div>
    </form>
  );
}
