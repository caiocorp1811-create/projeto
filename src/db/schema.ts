import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

/** Clientes. `code` é o código XP vindo da planilha (chave natural). */
export const clients = pgTable("clients", {
  id: id(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  openedOn: date("opened_on", { mode: "string" }),
  /** Perfil de investidor como veio do HUB XP (ou editado à mão). */
  suitability: text("suitability"),
  /** "Data/hr da últ. mov." do relatório Minha carteira. */
  lastMovementAt: timestamp("last_movement_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Registro de cada upload de planilha (auditoria). */
export const imports = pgTable("imports", {
  id: id(),
  filename: text("filename").notNull(),
  /** "planilha" (consolidada antiga) ou "hub" (Minha carteira + Diversificação). */
  kind: text("kind").notNull().default("planilha"),
  fileHash: text("file_hash").notNull(),
  summary: jsonb("summary").notNull(),
  createdAt: createdAt(),
});

/** Saldo de um cliente em uma data de fechamento. Uma linha por (cliente, data). */
export const balanceSnapshots = pgTable(
  "balance_snapshots",
  {
    id: id(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    asOf: date("as_of", { mode: "string" }).notNull(),
    balance: numeric("balance", { precision: 16, scale: 2 }).notNull(),
    /** Saldo disponível em conta (relatório Minha carteira). */
    available: numeric("available", { precision: 16, scale: 2 }),
    importId: uuid("import_id").references(() => imports.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("balance_snapshots_client_date_uq").on(t.clientId, t.asOf),
    index("balance_snapshots_as_of_idx").on(t.asOf),
  ],
);

/**
 * Diversificação da carteira (frações de 0 a 1). Classes da planilha:
 * RF, RV, CI (conta investimento = saldo disponível) e INT (internacional).
 */
export const allocationSnapshots = pgTable(
  "allocation_snapshots",
  {
    id: id(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    asOf: date("as_of", { mode: "string" }).notNull(),
    rf: numeric("rf", { precision: 8, scale: 6 }).notNull().default("0"),
    rv: numeric("rv", { precision: 8, scale: 6 }).notNull().default("0"),
    ci: numeric("ci", { precision: 8, scale: 6 }).notNull().default("0"),
    intl: numeric("intl", { precision: 8, scale: 6 }).notNull().default("0"),
    importId: uuid("import_id").references(() => imports.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (t) => [unique("allocation_snapshots_client_date_uq").on(t.clientId, t.asOf)],
);

/** To-do interno. `clientId` nulo = tarefa geral. */
export const tasks = pgTable(
  "tasks",
  {
    id: id(),
    clientId: uuid("client_id").references(() => clients.id, {
      onDelete: "cascade",
    }),
    title: text("title").notNull(),
    dueOn: date("due_on", { mode: "string" }),
    status: text("status").notNull().default("open"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("tasks_status_ck", sql`${t.status} in ('open', 'done')`),
    index("tasks_client_idx").on(t.clientId),
  ],
);

/** Observações internas do Caio. Nunca saem no modo apresentação. */
export const clientNotes = pgTable(
  "client_notes",
  {
    id: id(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    /** Título opcional (ex.: "Reunião de alinhamento"). */
    title: text("title"),
    /** Data do acontecimento (reunião, ligação). Nula = data de criação. */
    occurredOn: date("occurred_on", { mode: "string" }),
    body: text("body").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("client_notes_client_idx").on(t.clientId)],
);

/**
 * Ativos da carteira de cada cliente (relatório Diversificação do HUB XP),
 * uma foto por data de importação. Valores em reais; rentabilidade em fração.
 */
export const positions = pgTable(
  "positions",
  {
    id: id(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    asOf: date("as_of", { mode: "string" }).notNull(),
    /** rf | rv | ci | int (mesmas classes da diversificação). */
    assetClass: text("asset_class").notNull(),
    product: text("product"),
    subProduct: text("sub_product"),
    name: text("name").notNull(),
    issuer: text("issuer"),
    maturity: date("maturity", { mode: "string" }),
    quantity: numeric("quantity", { precision: 20, scale: 6 }),
    value: numeric("value", { precision: 16, scale: 2 }).notNull(),
    /** Rentabilidade/taxa em fração (0.135 = 13,5%), quando dá para saber. */
    profitability: numeric("profitability", { precision: 12, scale: 6 }),
    /** Texto original da taxa ou rentabilidade (ex.: "IPCA + 6,2%"). */
    rateLabel: text("rate_label"),
    /** Dias para resgate (0 = liquidez diária). Nulo = só no vencimento ou desconhecido. */
    liquidityDays: integer("liquidity_days"),
    /** "diaria" | "dias" | "vencimento" | null (sem informação). */
    liquidity: text("liquidity"),
    importId: uuid("import_id").references(() => imports.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (t) => [
    index("positions_client_date_idx").on(t.clientId, t.asOf),
    index("positions_maturity_idx").on(t.maturity),
  ],
);

/** Atalhos da visão geral ("Acessos"): nome, endereço e ícone, editáveis. */
export const quickLinks = pgTable("quick_links", {
  id: id(),
  label: text("label").notNull(),
  url: text("url").notNull(),
  icon: text("icon").notNull().default("link"),
  position: integer("position").notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});
