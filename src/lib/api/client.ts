/**
 * Cliente tipado da API, para usar no navegador (client components).
 *
 * Usa caminhos relativos e o cookie de sessão do Auth.js, então só funciona na
 * mesma origem da API. Em server components, chame as funções de `@/lib` direto.
 */
import type {
  ApiErrorBody,
  AssistantRequest,
  GlobalPosition,
  LinkInput,
  NoteInput,
  QuickLink,
  UpdateClientInput,
  ClientDetail,
  ClientList,
  ClientListParams,
  ClientPresentation,
  CreateTaskInput,
  Dashboard,
  ImportHistory,
  ImportSummary,
  Note,
  Task,
  TaskListParams,
  UpdateTaskInput,
} from "./types";

/** Erro devolvido pela API (`{ erro, detalhes? }`) ou falha de rede (status 0). */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public detalhes: ApiErrorBody["detalhes"] = undefined,
  ) {
    super(message);
    this.name = "ApiError";
  }

  /** Sessão ausente ou expirada: mande para o login. */
  get unauthorized() {
    return this.status === 401;
  }
}

type Query = Record<string, string | number | boolean | undefined>;

function withQuery(path: string, query?: Query) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== "") params.set(k, String(v));
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

async function request<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...rest,
      headers: json === undefined ? headers : { "Content-Type": "application/json", ...headers },
      body: json === undefined ? rest.body : JSON.stringify(json),
    });
  } catch {
    throw new ApiError(0, "Não foi possível conectar ao servidor.");
  }

  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = body as ApiErrorBody | null;
    throw new ApiError(res.status, err?.erro ?? `Erro ${res.status}.`, err?.detalhes);
  }
  return body as T;
}

export const api = {
  dashboard: () => request<Dashboard>("/dashboard"),

  clients: {
    list: (params: ClientListParams = {}) => request<ClientList>(withQuery("/clients", params)),
    get: (id: string) => request<ClientDetail>(`/clients/${id}`),
    presentation: (id: string) => request<ClientPresentation>(`/clients/${id}/presentation`),
    notes: (id: string) => request<{ notas: Note[] }>(`/clients/${id}/notes`),
    addNote: (id: string, input: string | NoteInput) =>
      request<Note>(`/clients/${id}/notes`, { method: "POST", json: typeof input === "string" ? { texto: input } : input }),
    update: (id: string, input: UpdateClientInput) =>
      request<{ id: string; nome: string; codigo: string; suitability: string | null }>(`/clients/${id}`, {
        method: "PATCH",
        json: input,
      }),
    remove: (id: string) => request<void>(`/clients/${id}`, { method: "DELETE" }),
  },

  links: {
    list: () => request<{ acessos: QuickLink[] }>("/links"),
    create: (input: LinkInput) => request<QuickLink>("/links", { method: "POST", json: input }),
    update: (id: string, input: Partial<LinkInput>) => request<QuickLink>(`/links/${id}`, { method: "PATCH", json: input }),
    remove: (id: string) => request<void>(`/links/${id}`, { method: "DELETE" }),
  },

  positions: () => request<{ ativos: GlobalPosition[] }>("/positions"),

  assistant: (input: AssistantRequest) =>
    request<{ resposta: string }>("/assistant", { method: "POST", json: input }),

  notes: {
    update: (id: string, input: string | Partial<NoteInput>) =>
      request<Note>(`/notes/${id}`, { method: "PATCH", json: typeof input === "string" ? { texto: input } : input }),
    remove: (id: string) => request<void>(`/notes/${id}`, { method: "DELETE" }),
  },

  tasks: {
    list: (params: TaskListParams = {}) =>
      request<{ tarefas: Task[] }>(withQuery("/tasks", params)),
    create: (input: CreateTaskInput) => request<Task>("/tasks", { method: "POST", json: input }),
    update: (id: string, input: UpdateTaskInput) =>
      request<Task>(`/tasks/${id}`, { method: "PATCH", json: input }),
    complete: (id: string) => api.tasks.update(id, { status: "done" }),
    reopen: (id: string) => api.tasks.update(id, { status: "open" }),
    remove: (id: string) => request<void>(`/tasks/${id}`, { method: "DELETE" }),
  },

  imports: {
    /** Relatórios do HUB XP (os dois obrigatórios). `data`: AAAA-MM-DD da posição (padrão: hoje). */
    uploadHub: (carteira: File, diversificacao: File, data?: string) => {
      const form = new FormData();
      form.set("carteira", carteira);
      form.set("diversificacao", diversificacao);
      if (data) form.set("data", data);
      return request<ImportSummary>("/imports", { method: "POST", body: form });
    },
    /** Planilha consolidada antiga (.xlsx de até 5 MB). */
    upload: (arquivo: File) => {
      const form = new FormData();
      form.set("arquivo", arquivo);
      return request<ImportSummary>("/imports", { method: "POST", body: form });
    },
    list: () => request<ImportHistory>("/imports"),
  },
};
