// Dashboard API client. Mutations send JSON (the API refuses anything else).
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}

const DEFAULT_MESSAGES: Record<number, string> = {
  401: "Your sign-in has expired. Reload the page to sign in again.",
  403: "You don't have permission to do that.",
  404: "That no longer exists. Reload the page.",
  409: "That change isn't allowed.",
};

export async function api<T>(path: string, init: { method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/admin${path}`, {
      method: init.method ?? "GET",
      headers: init.body === undefined ? { accept: "application/json" } : { accept: "application/json", "content-type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      credentials: "same-origin",
    });
  } catch {
    // Access answers an expired session with a redirect to its sign-in page,
    // which fetch can't follow across origins, so it lands here too.
    throw new ApiError(0, "Couldn't reach the server. Check your connection, or reload the page to sign in again.");
  }
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string; fields?: Record<string, string> };
  if (!res.ok) {
    throw new ApiError(res.status, data.message ?? DEFAULT_MESSAGES[res.status] ?? "Something went wrong on the server. Try again.", data.error, data.fields);
  }
  return data as T;
}

/** Uploads one compressed photo with progress (fetch can't report upload progress). */
export function uploadPhoto(
  full: Blob,
  medium: Blob,
  thumb: Blob,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<{ id: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const ext = full.type === "image/jpeg" ? "jpg" : "webp";
    const form = new FormData();
    form.append("full", full, `full.${ext}`);
    form.append("medium", medium, `medium.${ext}`);
    form.append("thumb", thumb, `thumb.${ext}`);
    xhr.open("POST", "/api/admin/uploads");
    xhr.setRequestHeader("accept", "application/json");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      let data: { id?: string; width?: number; height?: number; message?: string; error?: string } = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        /* not JSON */
      }
      if (xhr.status === 201 && data.id) resolve(data as { id: string; width: number; height: number });
      else reject(new ApiError(xhr.status, data.message ?? DEFAULT_MESSAGES[xhr.status] ?? "The photo didn't upload. Try again.", data.error));
    };
    xhr.onerror = () => reject(new ApiError(0, "The photo didn't upload. Check your connection."));
    xhr.onabort = () => reject(new ApiError(0, "Cancelled", "aborted"));
    signal?.addEventListener("abort", () => xhr.abort());
    xhr.send(form);
  });
}
